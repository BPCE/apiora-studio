import * as bcrypt from 'bcrypt';

const SALT_ROUNDS = 10;

async function main(): Promise<void> {
  const plain = process.argv[2];
  if (!plain) {
    console.error('Usage: pnpm admin:hash-password <plain-password>');
    process.exit(1);
  }

  const hash = await bcrypt.hash(plain, SALT_ROUNDS);
  process.stdout.write(`${hash}\n`);
}

void main();
