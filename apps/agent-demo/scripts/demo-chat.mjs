// Drives the demo conversation against a running `eve dev` (default http://127.0.0.1:2000).
import { Client } from "eve/client";
const client = new Client({ baseUrl: process.env.EVE_URL ?? "http://127.0.0.1:2000" });
const turns = process.argv.slice(2).length ? process.argv.slice(2) : [
  "Give my agent a $20 card with a $5 per-transaction limit, then pay this 402 API http://localhost:4021/premium-data",
  "Now pay http://localhost:4021/expensive",
  "What's my balance?",
];
const { session, delivery } = await client.sessions.create({ message: turns[0] });
let r = await delivery.result();
console.log(`\n> ${turns[0]}\n${r.status}: ${r.reply ?? JSON.stringify(r.error)}`);
for (const t of turns.slice(1)) {
  r = await (await session.send(t)).result();
  console.log(`\n> ${t}\n${r.status}: ${r.reply ?? JSON.stringify(r.error)}`);
}
