// Create or reset a dashboard login.
// Usage: npm run create-user -- <username> <password>
import { randomBytes, scrypt } from 'node:crypto'
import { promisify } from 'node:util'
import mysql from 'mysql2/promise'

const [username, password] = process.argv.slice(2)
if (!username || !password || password.length < 10) {
  console.error('Usage: npm run create-user -- <username> <password>   (password: 10+ characters)')
  process.exit(1)
}
const salt = randomBytes(16)
const hash = `scrypt$${salt.toString('base64')}$${(await promisify(scrypt)(password, salt, 64)).toString('base64')}`
const db = await mysql.createConnection({ uri: process.env.DATABASE_URL })
await db.execute('INSERT INTO users (username, password_hash) VALUES (?, ?) ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)', [username, hash])
console.log(`User "${username}" saved.`)
await db.end()
