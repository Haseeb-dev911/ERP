-- The employees an attendance location is for. None listed means it is for everyone.
ALTER TABLE "hr_locations" ADD COLUMN "employeeIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
