# Folder Structure

npm workspaces: `erp/backend`, `erp/frontend`.

```
erp/
├── backend/
│   ├── prisma/            schema/ (base, platform, payroll), migrations/
│   ├── src/               app, server, config, database, middleware, shared, modules/{auth,companies}
│   ├── payroll/
│   │   ├── src/           routes, setup, modules/<feature>/{routes,controller,service,repository,validation}
│   │   ├── docs/
│   │   └── tests/
│   └── scripts/
├── docs/                  global docs
└── frontend/
    ├── src/               app/ (thin route files), components/, lib/
    └── payroll/
        ├── src/           shell, types, screens/
        └── docs/
```

The layering inside a module follows PulseFlow's backend. Files are `kebab-case` with a role suffix (`loans.service.ts`).
