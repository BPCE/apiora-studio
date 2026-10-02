import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';

import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';

@Injectable()
export class PasswordService implements PasswordHasherPort {
  private readonly saltRounds = 10;

  async hash(plainPassword: string): Promise<string> {
    return bcrypt.hash(plainPassword, this.saltRounds);
  }

  async compare(plainPassword: string, passwordHash: string): Promise<boolean> {
    return bcrypt.compare(plainPassword, passwordHash);
  }
}
