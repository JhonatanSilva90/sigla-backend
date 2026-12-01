import { UserRole } from "@prisma/client";

export interface CreateUserDTO {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
  cpf?: string;
  formacao?: string;
  numeroRegistro?: string;
  dataValidadeCadastro?: string;
  active?: boolean;
}

export interface UpdateUserDTO {
  name?: string;
  email?: string;
  password?: string;
  role?: UserRole;
  cpf?: string;
  formacao?: string;
  numeroRegistro?: string;
  dataValidadeCadastro?: string;
  active?: boolean;
}
