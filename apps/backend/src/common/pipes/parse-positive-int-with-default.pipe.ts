import { Injectable } from '@nestjs/common';

import type { PipeTransform } from '@nestjs/common';

@Injectable()
export class ParsePositiveIntWithDefaultPipe implements PipeTransform {
  constructor(private readonly defaultValue: number) {}

  transform(value: string | undefined): number {
    const parsedValue = Number.parseInt(value ?? '', 10);
    if (!Number.isInteger(parsedValue) || parsedValue <= 0) {
      return this.defaultValue;
    }

    return parsedValue;
  }
}
