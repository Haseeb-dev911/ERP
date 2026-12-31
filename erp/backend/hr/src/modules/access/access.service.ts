import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { env } from "../../../../src/config/env";
import { prisma, withAccountsAndTenant, withTenant, type Tx } from "../../../../src/database/prisma";
import type { Prisma } from "../../../../src/generated/prisma/client";
import { emailService } from "../../../../src/infrastructure/email/email.service";
import { audit } from "../../../../src/shared/audit";
import { randomToken, sha256 } from "../../../../src/shared/crypto";
import { AppError } from "../../../../src/shared/errors";
import type { Ctx } from "../../../../src/shared/http";
import { hashPassword } from "../../../../src/shared/password";
import { fullName, lockCompany, requireEmployee } from "../../shared/employee";
import { tellOwner, withoutLinks } from "../../shared/notify";
import type { ManagerPermission, Permission } from "../../shared/permissions";
import { accountKey, addressKey, DAILY_EMAIL_LIMIT, DAILY_INVITES_PER_ADDRESS, DAILY_INVITES_PER_ADDRESS_OVERALL, takeAllowance } from "../../shared/quota";
import { DASHBOARD_NAMES, DASHBOARDS, linkedEmployeeId, type Dashboard } from "../../shared/self";
import { INVALID_INVITATION, type acceptSchema, type Grants, type inviteSchema, type Scope, type tokenSchema } from "./access.validation";

export const INVITATION_HOURS = 72;
const RESEND_WAIT_MS = 60_000;

type Grant = { dashboard: Dashboard; roleId: string };
export interface Viewer { id: string; email: string }

const grantsOf = (access: unknown) => access as Grant[];
const labels = (grants: { dashboard: string }[]) => DASHBOARDS.filter((d) => grants.some((g) => g.dashboard === d)).map((d) => DASHBOARD_NAMES[d]).join(", ");
const fieldError = (field: string, message: string) => AppError.badRequest(message, [{ field, message }]);
const tooMany = (message: string) => new AppError(message, 429, "RATE_LIMITED");
const open = (companyId: string) => ({ companyId, acceptedAt: null, revokedAt: null });
const companyOf = (ctx: Ctx) => prisma.company.findUniqueOrThrow({ where: { id: ctx.companyId }, select: { name: true, ownerId: true } });

/** HR access is the owner's to give, change and take away. */
function assertOwnerForHr(isOwner: boolean, grants: { dashboard: string }[]) {
  if (!isOwner && grants.some((g) => g.dashboard === "HR")) throw AppError.forbidden("Only the company's owner can give, change or remove HR access.");
}

async function resolveGrants(tx: Tx, companyId: string, isOwner: boolean, wanted: Grants) {
  assertOwnerForHr(isOwner, wanted);
  const grants: Grant[] = [];
  for (const { dashboard, roleId } of wanted) {
    // Manager and Employee have one role each, so naming it is optional.
    const role = roleId || dashboard !== "HR"
      ? await tx.hrRole.findFirst({ where: { companyId, dashboard, ...(roleId ? { id: roleId } : {}) } })
      : null;
    if (!role) throw fieldError("access", `Choose a ${DASHBOARD_NAMES[dashboard]} role.`);
    grants.push({ dashboard, roleId: role.id });
  }
  return grants;
}

/** Who is making a change to access, and what their own HR role allows. */
export interface Actor { isOwner: boolean; held: ReadonlySet<string> }

/** The HR permission that covers each thing a manager can do. */
const COVERED_BY: Record<ManagerPermission, Permission> = {
  "team.employees.view": "employees.view", "team.calendar.view": "calendar.view",
  "team.leaves.view": "leaves.view", "team.leaves.add": "leaves.add", "team.leaves.approve": "leaves.approve",
  "team.attendance.view": "attendance.view", "team.attendance.clock": "attendance.manage",
  "team.toil.view": "time.view", "team.toil.add": "time.add", "team.toil.approve": "time.approve",
  "team.overtime.view": "time.view", "team.overtime.add": "time.add", "team.overtime.approve": "time.approve",
  "team.claims.view": "expenses.view", "team.claims.approve": "claims.approve",
};

/** Staff cannot hand out a Manager login that can do more than they can themselves. */
async function assertMayGiveManager(tx: Tx, companyId: string, actor: Actor) {
  if (actor.isOwner) return;
  const role = await tx.hrRole.findFirst({ where: { companyId, dashboard: "MANAGER" }, select: { permissions: true } });
  if (role?.permissions.some((p) => !actor.held.has(COVERED_BY[p as ManagerPermission]))) {
    throw AppError.forbidden("Your HR role does not cover everything a manager can do, so ask the owner to give Manager access.");
  }
}

/**
 * Staff may not arrange a manager's team so that it includes themselves, or change their own team:
 * that would let them approve their own requests through another login.
 */
async function assertNotOwnTeam(tx: Tx, ctx: Ctx, actor: Actor, managerId: string, scope: Scope) {
  if (actor.isOwner) return;
  const companyId = ctx.companyId;
  const own = await linkedEmployeeId(tx, companyId, ctx.user.id);
  if (!own) return;
  if (own === managerId) throw AppError.forbidden("You cannot change your own team. Ask the owner.");
  const me = await tx.hrEmployee.findFirst({ where: { companyId, employeeId: own }, select: { teamId: true, groupId: true } });
  const before = await tx.hrManagerScope.findMany({ where: { companyId, managerId } });
  // Only what is being added: an arrangement the owner made stays editable.
  const added = (ids: string[], id: string | null | undefined, column: "employeeId" | "teamId" | "groupId") =>
    !!id && ids.includes(id) && !before.some((s) => s[column] === id);
  if (added(scope.employeeIds, own, "employeeId") || added(scope.teamIds, me?.teamId, "teamId") || added(scope.groupIds, me?.groupId, "groupId")) {
    throw AppError.forbidden("This would put you in the manager's team, so ask the owner to do it.");
  }
}

async function assertScope(tx: Tx, companyId: string, managerId: string, scope: Scope) {
  const unique = (ids: string[]) => [...new Set(ids)];
  if (scope.employeeIds.includes(managerId)) throw fieldError("employeeIds", "A manager is not part of their own team.");
  const employees = unique(scope.employeeIds);
  if (employees.length !== (await tx.employee.count({ where: { companyId, id: { in: employees } } }))) throw fieldError("employeeIds", "Select employees from the list.");
  for (const [field, list, ids] of [["teamIds", "team", unique(scope.teamIds)], ["groupIds", "group", unique(scope.groupIds)]] as const) {
    if (ids.length !== (await tx.hrListValue.count({ where: { companyId, list, id: { in: ids } } }))) throw fieldError(field, `Select a ${list} from the list.`);
  }
}

async function saveScope(tx: Tx, companyId: string, managerId: string, scope: Scope) {
  await tx.hrManagerScope.deleteMany({ where: { companyId, managerId } });
  await tx.hrManagerScope.createMany({
    data: [
      ...[...new Set(scope.employeeIds)].map((employeeId) => ({ companyId, managerId, employeeId })),
      ...[...new Set(scope.teamIds)].map((teamId) => ({ companyId, managerId, teamId })),
      ...[...new Set(scope.groupIds)].map((groupId) => ({ companyId, managerId, groupId })),
    ],
  });
}

/** One login is one employee of a company, and one employee has one login. */
async function assertLinkable(tx: Tx, companyId: string, employeeId: string, userId: string | null) {
  const linked = (await tx.hrEmployee.findUnique({ where: { companyId_employeeId: { companyId, employeeId } }, select: { userId: true } }))?.userId;
  if (linked && linked !== userId) throw AppError.conflict("This employee already has online access with another email. Remove that access first.", "email");
  if (userId && (await tx.hrEmployee.count({ where: { companyId, userId, employeeId: { not: employeeId } } }))) {
    throw AppError.conflict("That email already has access as another employee.", "email");
  }
}

const link = (tx: Tx, companyId: string, employeeId: string, userId: string) =>
  tx.hrEmployee.upsert({ where: { companyId_employeeId: { companyId, employeeId } }, create: { companyId, employeeId, userId }, update: { userId } });

async function giveDashboards(tx: Tx, companyId: string, userId: string, grants: Grant[]) {
  for (const { dashboard, roleId } of grants) {
    await tx.hrMember.upsert({
      where: { companyId_userId_dashboard: { companyId, userId, dashboard } },
      create: { companyId, userId, dashboard, roleId }, update: { roleId },
    });
  }
}

/** Counted in the same transaction, so a refused or failed request costs nothing. */
async function spendAllowance(tx: Tx, ownerId: string, address?: string) {
  if (address && !((await takeAllowance(addressKey(address, ownerId), DAILY_INVITES_PER_ADDRESS, tx))
    && (await takeAllowance(addressKey(address), DAILY_INVITES_PER_ADDRESS_OVERALL, tx)))) {
    throw tooMany("That address has had too many invitations today. Try again tomorrow.");
  }
  if (!(await takeAllowance(accountKey(ownerId), DAILY_EMAIL_LIMIT, tx))) throw tooMany("Today's email limit is used up. Try again tomorrow.");
}

/** Sent after the change is saved. A mail that fails can be sent again, so it does not undo anything. */
async function send(mail: () => Promise<unknown>) {
  try {
    await mail();
    return true;
  } catch (err) {
    console.error("Access email not sent:", (err as Error).message);
    return false;
  }
}

const sendInvitation = (to: string, companyId: string, token: string, company: string, inviter: string, grants: Grant[]) =>
  send(() => emailService.sendInvitation({
    to,
    url: `${env.FRONTEND_URL}/accept-invite?company=${companyId}&token=${token}`,
    // Both names are typed by users, so neither may carry a link into the email.
    company: withoutLinks(company), inviter: withoutLinks(inviter), dashboards: labels(grants),
    expires: `${INVITATION_HOURS} hours`,
  }));

const newToken = () => {
  const token = randomToken(32);
  return { token, tokenHash: sha256(token), expiresAt: new Date(Date.now() + INVITATION_HOURS * 3_600_000), sentAt: new Date() };
};

/** The open invitation a token belongs to, with its company; the same answer for every reason it might not be. */
async function findByToken({ companyId, token }: z.output<typeof tokenSchema>) {
  const company = await prisma.company.findFirst({ where: { id: companyId, module: "HR" }, select: { name: true, ownerId: true } });
  const invitation = company && (await withTenant(companyId, async (tx) => {
    const row = await tx.hrInvitation.findFirst({
      where: { ...open(companyId), tokenHash: sha256(token), expiresAt: { gt: new Date() } },
      include: { employee: { select: { firstName: true, lastName: true } } },
    });
    if (!row || row.createdByUserId === company.ownerId) return row;
    // Sent by staff: it stands only while the sender may still send it.
    const sender = { companyId, userId: row.createdByUserId };
    const member = await tx.hrMember.findFirst({ where: { ...sender, dashboard: "HR" }, select: { role: { select: { permissions: true } } } });
    const link = await tx.hrEmployee.findFirst({ where: sender, select: { employee: { select: { status: true } } } });
    return member?.role.permissions.includes("roles.manage") && (!link || link.employee.status === "ACTIVE") ? row : null;
  }));
  if (!company || !invitation) throw AppError.badRequest(INVALID_INVITATION);
  return { company, invitation };
}

export const accessService = {
  /** Everyone who can open this company, the owner first. */
  async people(ctx: Ctx) {
    const { ownerId } = await companyOf(ctx);
    const { members, links } = await withTenant(ctx.companyId, async (tx) => ({
      members: await tx.hrMember.findMany({ where: { companyId: ctx.companyId }, include: { role: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
      links: await tx.hrEmployee.findMany({
        where: { companyId: ctx.companyId, userId: { not: null } },
        select: { userId: true, employeeId: true, employee: { select: { code: true, firstName: true, lastName: true } } },
      }),
    }));
    const ids = [...new Set([ownerId, ...members.map((m) => m.userId)])];
    const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, email: true, mobile: true } })).map((u) => [u.id, u]));
    return ids.filter((id) => users.has(id)).map((id) => {
      const isOwner = id === ownerId;
      const access = members.filter((m) => m.userId === id)
        .map((m) => ({ dashboard: m.dashboard, roleId: m.roleId, roleName: m.role.name }))
        .sort((a, b) => DASHBOARDS.indexOf(a.dashboard) - DASHBOARDS.indexOf(b.dashboard));
      const linked = links.find((l) => l.userId === id);
      return {
        ...users.get(id)!, isOwner, access,
        role: isOwner ? "Owner (all permissions)" : access.map((a) => `${DASHBOARD_NAMES[a.dashboard]}: ${a.roleName}`).join(", "),
        employeeId: linked?.employeeId ?? null,
        employee: linked ? `${fullName(linked.employee)} (${linked.employee.code})` : "",
      };
    });
  },

  invitations: (ctx: Ctx) =>
    withTenant(ctx.companyId, async (tx) =>
      (await tx.hrInvitation.findMany({
        where: open(ctx.companyId), include: { employee: { select: { code: true, firstName: true, lastName: true } } }, orderBy: { createdAt: "desc" }, take: 1000,
      })).map((i) => ({
        id: i.id, email: i.email, employeeId: i.employeeId, employee: i.employee ? `${fullName(i.employee)} (${i.employee.code})` : "",
        dashboards: labels(grantsOf(i.access)), sentAt: i.sentAt, expiresAt: i.expiresAt, expired: i.expiresAt <= new Date(), invitedBy: i.createdByName,
      }))),

  /** What the Online Access window of one employee shows. */
  async employee(ctx: Ctx, employeeId: string) {
    const { ownerId } = await companyOf(ctx);
    const found = await withTenant(ctx.companyId, async (tx) => {
      const companyId = ctx.companyId;
      const employee = await requireEmployee(tx, companyId, employeeId);
      const userId = employee.hr?.userId ?? null;
      return {
        employee, userId,
        members: userId ? await tx.hrMember.findMany({ where: { companyId, userId } }) : [],
        invitation: await tx.hrInvitation.findFirst({ where: { ...open(companyId), employeeId }, orderBy: { createdAt: "desc" } }),
        scopes: await tx.hrManagerScope.findMany({ where: { companyId, managerId: employeeId } }),
      };
    });
    const user = found.userId ? await prisma.user.findUnique({ where: { id: found.userId }, select: { name: true, email: true } }) : null;
    const { invitation, scopes } = found;
    return {
      email: found.employee.email,
      linked: user ? {
        userId: found.userId, name: user.name, email: user.email, isOwner: found.userId === ownerId,
        access: found.members.map((m) => ({ dashboard: m.dashboard, roleId: m.roleId })),
      } : null,
      invitation: invitation && {
        id: invitation.id, email: invitation.email, access: grantsOf(invitation.access), sentAt: invitation.sentAt,
        expiresAt: invitation.expiresAt, expired: invitation.expiresAt <= new Date(),
      },
      scope: {
        employeeIds: scopes.flatMap((s) => s.employeeId ?? []), teamIds: scopes.flatMap((s) => s.teamId ?? []), groupIds: scopes.flatMap((s) => s.groupId ?? []),
      },
    };
  },

  /**
   * Gives a person dashboards. Someone who has not yet accepted an invitation from this company is
   * emailed one and gets nothing until they accept; someone who has is granted access at once.
   */
  async invite(ctx: Ctx, actor: Actor, input: z.output<typeof inviteSchema>) {
    const { isOwner } = actor;
    const companyId = ctx.companyId;
    const { email, employeeId, scope } = input;
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    const company = await companyOf(ctx);
    const isOwnerEmail = user?.id === company.ownerId;
    if (isOwnerEmail && !isOwner) throw AppError.conflict("That is the owner's email address.", "email");
    if (user?.id === ctx.user.id && !isOwner) throw AppError.forbidden("You cannot change your own access.");

    const done = await withTenant(companyId, async (tx) => {
      await lockCompany(tx, companyId);
      const grants = await resolveGrants(tx, companyId, isOwner, input.access);
      const employee = employeeId ? await requireEmployee(tx, companyId, employeeId) : null;
      if (!employee && grants.some((g) => g.dashboard !== "HR")) throw fieldError("employeeId", "Choose the employee this access is for.");
      if (employee && employee.status !== "ACTIVE") throw AppError.conflict("Only an active employee can be given access.");
      const manages = !!employee && grants.some((g) => g.dashboard === "MANAGER");
      if (manages) await assertMayGiveManager(tx, companyId, actor);
      if (scope && manages) {
        await assertScope(tx, companyId, employee.id, scope);
        await assertNotOwnTeam(tx, ctx, actor, employee.id, scope);
      }
      // An employee's login belongs to the employee, so staff send it where the record says they are.
      if (!isOwner && employee?.email && employee.email.toLowerCase() !== email.toLowerCase()) {
        throw fieldError("email", "Use the work email on this employee's record, or ask the owner to send it elsewhere.");
      }
      // Accepted before (or the owner): there is nothing left to confirm.
      const accepted = !!user && (isOwnerEmail || (await tx.hrMember.count({ where: { companyId, userId: user.id } })) > 0);
      if (employee) {
        await assertLinkable(tx, companyId, employee.id, accepted ? user!.id : (user?.id ?? null));
        if (scope && manages) await saveScope(tx, companyId, employee.id, scope);
      }

      const who = employee ? fullName(employee) : email;
      if (accepted) {
        await spendAllowance(tx, company.ownerId);
        if (!isOwnerEmail) await giveDashboards(tx, companyId, user!.id, grants);
        if (employee) await link(tx, companyId, employee.id, user!.id);
        await audit(tx, ctx, "Action", `access of ${email}`, `Gave ${isOwnerEmail ? "the owner's employee record" : `${labels(grants)} access`}`);
        await tellOwner(tx, companyId, ctx.user.id, `access:${randomUUID()}`, "Online access given", `${ctx.user.name} gave ${labels(grants)} access for ${who} to ${email}.`);
        return { status: "GRANTED" as const, grants };
      }

      await spendAllowance(tx, company.ownerId, email);
      const replaced = { ...open(companyId), OR: [{ email }, ...(employeeId ? [{ employeeId }] : [])] };
      // A new invitation replaces the waiting ones, which staff may not do to the owner's HR invitation.
      if (!isOwner && (await tx.hrInvitation.findMany({ where: replaced, select: { access: true } })).some((i) => grantsOf(i.access).some((g) => g.dashboard === "HR"))) {
        throw AppError.conflict("The owner has invited this person to HR access. Ask the owner.", "email");
      }
      await tx.hrInvitation.updateMany({ where: replaced, data: { revokedAt: new Date() } });
      const { token, ...fresh } = newToken();
      await tx.hrInvitation.create({
        data: {
          companyId, email, employeeId, access: grants as unknown as Prisma.InputJsonValue, ...fresh,
          createdByUserId: ctx.user.id, createdByName: ctx.user.name,
        },
      });
      // A first work email, when the employee has none and nobody else uses this one.
      if (employee && !employee.email && !(await tx.employee.count({ where: { companyId, email } }))) {
        await tx.employee.update({ where: { companyId_id: { companyId, id: employee.id } }, data: { email } });
      }
      await audit(tx, ctx, "Created", `invitation of ${email}`, `Invited to ${labels(grants)} access`);
      await tellOwner(tx, companyId, ctx.user.id, `access:${randomUUID()}`, "Invitation sent", `${ctx.user.name} invited ${email} to ${labels(grants)} access for ${who}.`);
      return { status: "INVITED" as const, grants, token };
    });

    if (done.status === "GRANTED") {
      const emailSent = await send(() => emailService.sendAccessGranted({
        to: email, url: `${env.FRONTEND_URL}/hr`, company: withoutLinks(company.name), dashboards: labels(done.grants),
      }));
      return { status: done.status, emailSent };
    }
    return { status: done.status, emailSent: await sendInvitation(email, companyId, done.token, company.name, ctx.user.name, done.grants) };
  },

  async resend(ctx: Ctx, isOwner: boolean, id: string) {
    const companyId = ctx.companyId;
    const company = await companyOf(ctx);
    const done = await withTenant(companyId, async (tx) => {
      await lockCompany(tx, companyId);
      const row = await tx.hrInvitation.findFirst({ where: { ...open(companyId), id } });
      if (!row) throw AppError.notFound("Invitation not found.");
      assertOwnerForHr(isOwner, grantsOf(row.access));
      if (Date.now() - row.sentAt.getTime() < RESEND_WAIT_MS) throw tooMany("Wait a minute before sending it again.");
      await spendAllowance(tx, company.ownerId, row.email);
      // A new token each time, so only the newest email works.
      const { token, ...fresh } = newToken();
      await tx.hrInvitation.update({ where: { id }, data: { ...fresh, sendCount: { increment: 1 } } });
      await audit(tx, ctx, "Action", `invitation of ${row.email}`, "Sent the invitation again");
      return { token, email: row.email, grants: grantsOf(row.access) };
    });
    return { emailSent: await sendInvitation(done.email, companyId, done.token, company.name, ctx.user.name, done.grants) };
  },

  revoke: (ctx: Ctx, isOwner: boolean, id: string) =>
    withTenant(ctx.companyId, async (tx) => {
      await lockCompany(tx, ctx.companyId);
      const row = await tx.hrInvitation.findFirst({ where: { ...open(ctx.companyId), id } });
      if (!row) throw AppError.notFound("Invitation not found.");
      assertOwnerForHr(isOwner, grantsOf(row.access));
      await tx.hrInvitation.update({ where: { id }, data: { revokedAt: new Date() } });
      await audit(tx, ctx, "Action", `invitation of ${row.email}`, "Revoked the invitation");
    }),

  /** Replaces a member's dashboards and roles. */
  async change(ctx: Ctx, actor: Actor, userId: string, wanted: Grants) {
    const { isOwner } = actor;
    const companyId = ctx.companyId;
    const { ownerId } = await companyOf(ctx);
    if (userId === ownerId) throw AppError.conflict("The owner has every permission, so there is nothing to change.");
    if (userId === ctx.user.id && !isOwner) throw AppError.forbidden("You cannot change your own access.");
    await withTenant(companyId, async (tx) => {
      await lockCompany(tx, companyId);
      const current = await tx.hrMember.findMany({ where: { companyId, userId } });
      if (!current.length) throw AppError.notFound("This person has no access here.");
      assertOwnerForHr(isOwner, current);
      const grants = await resolveGrants(tx, companyId, isOwner, wanted);
      const employeeId = await linkedEmployeeId(tx, companyId, userId);
      if (!employeeId && grants.some((g) => g.dashboard !== "HR")) {
        throw fieldError("access", "Link this person to an employee first, with Online Access on the employee.");
      }
      if (grants.some((g) => g.dashboard === "MANAGER") && !current.some((m) => m.dashboard === "MANAGER")) await assertMayGiveManager(tx, companyId, actor);
      await tx.hrMember.deleteMany({ where: { companyId, userId, dashboard: { notIn: grants.map((g) => g.dashboard) } } });
      await giveDashboards(tx, companyId, userId, grants);
      if (employeeId && !grants.some((g) => g.dashboard === "MANAGER")) await tx.hrManagerScope.deleteMany({ where: { companyId, managerId: employeeId } });
      await audit(tx, ctx, "Updated", "access", `Set a user's access to ${labels(grants)}`);
      await tellOwner(tx, companyId, ctx.user.id, `access:${randomUUID()}`, "Online access changed", `${ctx.user.name} set a user's access to ${labels(grants)}.`);
    });
  },

  /** Takes every dashboard away and unlinks the employee. The account and the employee record stay. */
  async remove(ctx: Ctx, isOwner: boolean, userId: string) {
    const companyId = ctx.companyId;
    const { ownerId } = await companyOf(ctx);
    if (!isOwner && (userId === ctx.user.id || userId === ownerId)) throw AppError.forbidden("You cannot remove this access.");
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    await withTenant(companyId, async (tx) => {
      await lockCompany(tx, companyId);
      const current = await tx.hrMember.findMany({ where: { companyId, userId } });
      const employeeId = await linkedEmployeeId(tx, companyId, userId);
      if (!current.length && !(userId === ownerId && employeeId)) throw AppError.notFound("This person has no access here.");
      assertOwnerForHr(isOwner, current);
      await tx.hrMember.deleteMany({ where: { companyId, userId } });
      if (employeeId) {
        await tx.hrEmployee.update({ where: { companyId_employeeId: { companyId, employeeId } }, data: { userId: null } });
        await tx.hrManagerScope.deleteMany({ where: { companyId, managerId: employeeId } });
      }
      const waiting = await tx.hrInvitation.findMany({
        where: { ...open(companyId), OR: [{ email: user?.email ?? "" }, { createdByUserId: userId }, ...(employeeId ? [{ employeeId }] : [])] },
        select: { id: true, access: true },
      });
      // The owner's HR invitations are not staff's to withdraw.
      const ids = waiting.filter((i) => isOwner || !grantsOf(i.access).some((g) => g.dashboard === "HR")).map((i) => i.id);
      await tx.hrInvitation.updateMany({ where: { ...open(companyId), id: { in: ids } }, data: { revokedAt: new Date() } });
      await audit(tx, ctx, "Deleted", `access of ${user?.email ?? "a user"}`, "Removed online access");
    });
  },

  saveScope: (ctx: Ctx, actor: Actor, employeeId: string, scope: Scope) =>
    withTenant(ctx.companyId, async (tx) => {
      await lockCompany(tx, ctx.companyId);
      const employee = await requireEmployee(tx, ctx.companyId, employeeId);
      await assertScope(tx, ctx.companyId, employeeId, scope);
      await assertMayGiveManager(tx, ctx.companyId, actor);
      await assertNotOwnTeam(tx, ctx, actor, employeeId, scope);
      await saveScope(tx, ctx.companyId, employeeId, scope);
      await audit(tx, ctx, "Updated", `employee ${employee.code}`, "Changed the team this manager looks after");
      await tellOwner(tx, ctx.companyId, ctx.user.id, `access:${randomUUID()}`, "Manager team changed", `${ctx.user.name} changed the team ${fullName(employee)} looks after.`);
    }),

  /** What the invitation page shows. Only someone holding the emailed token gets this far. */
  async preview(input: z.output<typeof tokenSchema>, viewer?: Viewer) {
    const { company, invitation } = await findByToken(input);
    const user = await prisma.user.findUnique({ where: { email: invitation.email }, select: { emailVerifiedAt: true } });
    return {
      company: company.name, email: invitation.email, employee: invitation.employee ? fullName(invitation.employee) : "",
      dashboards: labels(grantsOf(invitation.access)), expiresAt: invitation.expiresAt,
      needsPassword: !user?.emailVerifiedAt,
      signedIn: viewer?.email === invitation.email,
      signedInAs: viewer && viewer.email !== invitation.email ? viewer.email : null,
    };
  },

  /**
   * A new or never-verified account sets its password here: holding the token proves the address,
   * and any password someone else may have registered for it stops working. An existing account is
   * never re-passworded; its owner signs in first.
   */
  async accept(input: z.output<typeof acceptSchema>, viewer: Viewer | undefined, ip: string | undefined) {
    const { companyId } = input;
    const { invitation } = await findByToken(input);
    const email = invitation.email;
    const user = await prisma.user.findUnique({ where: { email } });
    const needsPassword = !user?.emailVerifiedAt;
    if (needsPassword) {
      const missing = [...(input.name ? [] : [{ field: "name", message: "Required." }]), ...(input.password ? [] : [{ field: "password", message: "Required." }])];
      if (missing.length) throw AppError.badRequest("Choose your name and a password.", missing);
    } else if (viewer?.id !== user.id) {
      throw new AppError(`Sign in as ${email} to accept this invitation.`, 403, "SIGN_IN_REQUIRED");
    }
    const passwordHash = needsPassword ? await hashPassword(input.password!) : null;

    await withAccountsAndTenant(companyId, async (tx) => {
      await lockCompany(tx, companyId);
      // Spends the token first, so it works once however many requests arrive.
      const spent = await tx.hrInvitation.updateMany({
        where: { ...open(companyId), id: invitation.id, tokenHash: invitation.tokenHash, expiresAt: { gt: new Date() } },
        data: { acceptedAt: new Date() },
      });
      if (!spent.count) throw AppError.badRequest(INVALID_INVITATION);

      let account = user;
      if (passwordHash) {
        const fresh = { name: input.name!, passwordHash, emailVerifiedAt: new Date(), failedLogins: 0, lockedUntil: null };
        account = user ? await tx.user.update({ where: { id: user.id }, data: fresh }) : await tx.user.create({ data: { email, ...fresh } });
        await tx.session.updateMany({ where: { userId: account.id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      const { id: userId, name } = account!;

      const offered = grantsOf(invitation.access);
      const roles = await tx.hrRole.findMany({ where: { companyId, id: { in: offered.map((g) => g.roleId) } }, select: { id: true } });
      const grants = offered.filter((g) => roles.some((r) => r.id === g.roleId));
      if (!grants.length) throw AppError.conflict("The role in this invitation no longer exists. Ask HR to send a new one.");

      if (invitation.employeeId) {
        const employee = await requireEmployee(tx, companyId, invitation.employeeId);
        if (employee.status !== "ACTIVE") throw AppError.conflict("This employee record is no longer active. Ask HR for help.");
        await assertLinkable(tx, companyId, employee.id, userId);
        await link(tx, companyId, employee.id, userId);
      }
      await giveDashboards(tx, companyId, userId, grants);
      await tx.hrInvitation.update({ where: { id: invitation.id }, data: { acceptedByUserId: userId } });
      await audit(tx, { user: { id: userId, name, email }, companyId, ip }, "Action", `access of ${email}`, `Accepted ${labels(grants)} access`);
    });
    return { email, passwordSet: needsPassword };
  },
};
