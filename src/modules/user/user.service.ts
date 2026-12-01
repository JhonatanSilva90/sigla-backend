import { UserRepository } from "./user.repository";
import { CreateUserDTO, UpdateUserDTO } from "./user.types";
import { hashPassword, comparePassword } from "../../utils/password";
import { generateToken } from "../../utils/jwt";
import type { User } from "@prisma/client";

export class UserService {
  private userRepository = new UserRepository();

  private toPublicUser(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      cpf: user.cpf,
      formacao: user.formacao,
      numeroRegistro: user.numeroRegistro,
      dataValidadeCadastro: user.dataValidadeCadastro,
      active: user.active,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  async create(data: CreateUserDTO) {
    const userExists = await this.userRepository.findByEmail(data.email);

    if (userExists) {
      throw new Error("User already exists");
    }

    const hashedPassword = await hashPassword(data.password);

    const user = await this.userRepository.create({
      name: data.name,
      email: data.email,
      password: hashedPassword,
      role: data.role,
      cpf: data.cpf,
      formacao: data.formacao,
      numeroRegistro: data.numeroRegistro,
      dataValidadeCadastro: data.dataValidadeCadastro,
      active: data.active ?? true,
    });

    return this.toPublicUser(user);
  }

  async findById(id: string) {
    const user = await this.userRepository.findById(id);

    if (!user) {
      throw new Error("User not found");
    }

    return this.toPublicUser(user);
  }

  async findAll() {
    const users = await this.userRepository.findAll();
    return users.map((user) => this.toPublicUser(user));
  }

  async update(id: string, data: UpdateUserDTO) {
    const userExists = await this.userRepository.findById(id);

    if (!userExists) {
      throw new Error("User not found");
    }

    if (data.email && data.email !== userExists.email) {
      const emailExists = await this.userRepository.findByEmail(data.email);
      if (emailExists) {
        throw new Error("Email already in use");
      }
    }

    const updateData: UpdateUserDTO = { ...data };
    if (data.password) {
      updateData.password = await hashPassword(data.password);
    }

    const user = await this.userRepository.update(id, updateData);
    return this.toPublicUser(user);
  }

  async delete(id: string) {
    const userExists = await this.userRepository.findById(id);

    if (!userExists) {
      throw new Error("User not found");
    }

    await this.userRepository.delete(id);
    return { message: "User deleted successfully" };
  }

  async login(email: string, password: string) {
    const user = await this.userRepository.findByEmail(email);

    if (!user) {
      throw new Error("Invalid email or password");
    }

    if (!user.active) {
      throw new Error("User is inactive");
    }

    const passwordMatch = await comparePassword(password, user.password);

    if (!passwordMatch) {
      throw new Error("Invalid email or password");
    }

    const token = generateToken({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      token,
      user: this.toPublicUser(user),
    };
  }
}
