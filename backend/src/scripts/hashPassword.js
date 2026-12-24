import bcrypt from 'bcryptjs';

const password = process.argv[2];
if (!password) {
  console.error('Pemakaian: npm run hash-password -- <password>');
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);
console.log('\nSalin ke backend/.env sebagai ADMIN_PASSWORD_HASH (nilai bootstrap tabel `users`):\n');
console.log(hash);
console.log('');
