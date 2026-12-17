-- Existing roles remain unconfirmed until an administrator verifies projects per role.
CREATE TABLE "RoleProjectPolicy" (
    "userId" TEXT NOT NULL,
    "roleProjectsJson" TEXT NOT NULL,

    CONSTRAINT "RoleProjectPolicy_pkey" PRIMARY KEY ("userId")
);
