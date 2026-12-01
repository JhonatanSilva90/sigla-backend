-- Align existing user roles with the SIGLA application profiles.
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TYPE "UserRole" RENAME TO "UserRole_old";

CREATE TYPE "UserRole" AS ENUM (
  'SECRETARY',
  'COORDINATOR',
  'ANALYST',
  'ADMINISTRATIVE',
  'TECHNICAL_RESPONSIBLE'
);

ALTER TABLE "User"
ALTER COLUMN "role" TYPE "UserRole"
USING (
  CASE "role"::text
    WHEN 'ADMIN' THEN 'COORDINATOR'
    WHEN 'USER' THEN 'SECRETARY'
    ELSE 'SECRETARY'
  END
)::text::"UserRole";

ALTER TABLE "User"
ALTER COLUMN "role" SET DEFAULT 'SECRETARY';

DROP TYPE "UserRole_old";

ALTER TABLE "User"
ADD COLUMN "cpf" TEXT,
ADD COLUMN "formacao" TEXT,
ADD COLUMN "numeroRegistro" TEXT,
ADD COLUMN "dataValidadeCadastro" TEXT,
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
