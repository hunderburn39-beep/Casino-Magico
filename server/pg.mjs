// Cliente Postgres mínimo (protocolo de mensagens v3), sem dependências.
// Suporta autenticação SCRAM-SHA-256, MD5 e texto simples, TLS opcional
// (sslmode=require) e consultas simples com resultados em texto.
// Chega para guardar e ler a cópia da base do casino.
import net from 'node:net';
import tls from 'node:tls';
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';

const int32 = n => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const msg = (type, body) => Buffer.concat([Buffer.from(type), int32(body.length + 4), body]);
const cstr = s => Buffer.from(s + '\0');

export function quote(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

export async function pgQuery(url, sql, { timeoutMs = 20000 } = {}) {
  const u = new URL(url);
  const user = decodeURIComponent(u.username), password = decodeURIComponent(u.password);
  const database = decodeURIComponent(u.pathname.slice(1)) || user;
  const ssl = ['require', 'verify-ca', 'verify-full', 'prefer'].includes(u.searchParams.get('sslmode'));
  let socket = net.connect({ host: u.hostname, port: Number(u.port || 5432) });
  await new Promise((res, rej) => { socket.once('connect', res); socket.once('error', rej); });
  if (ssl) {
    socket.write(Buffer.concat([int32(8), int32(80877103)]));
    const answer = await new Promise((res, rej) => { socket.once('data', d => res(d)); socket.once('error', rej); });
    if (answer[0] !== 0x53) throw new Error('O servidor Postgres não aceita TLS');
    socket = tls.connect({ socket, servername: u.hostname, rejectUnauthorized: false });
    await new Promise((res, rej) => { socket.once('secureConnect', res); socket.once('error', rej); });
  }

  let buf = Buffer.alloc(0), waiters = [], failure = null;
  socket.on('data', d => { buf = Buffer.concat([buf, d]); pump(); });
  socket.on('error', e => { failure = e; pump(); });
  socket.on('close', () => { failure = failure || new Error('Ligação Postgres fechada'); pump(); });
  function pump() {
    while (waiters.length) {
      if (buf.length >= 5) {
        const len = buf.readInt32BE(1);
        if (buf.length >= len + 1) {
          const m = { type: String.fromCharCode(buf[0]), body: buf.subarray(5, len + 1) };
          buf = buf.subarray(len + 1);
          waiters.shift().res(m); continue;
        }
      }
      if (failure) { waiters.shift().rej(failure); continue; }
      break;
    }
  }
  const next = () => new Promise((res, rej) => { waiters.push({ res, rej }); pump(); });
  const timer = setTimeout(() => { failure = new Error('Postgres demorou demasiado'); socket.destroy(); }, timeoutMs);
  const errorText = body => {
    const parts = {}; let i = 0;
    while (i < body.length && body[i] !== 0) { const code = String.fromCharCode(body[i]); const end = body.indexOf(0, i + 1); parts[code] = body.subarray(i + 1, end).toString(); i = end + 1; }
    return parts.M || 'erro do Postgres';
  };

  try {
    const params = Buffer.concat([int32(196608), cstr('user'), cstr(user), cstr('database'), cstr(database), cstr('client_encoding'), cstr('UTF8'), Buffer.from([0])]);
    socket.write(Buffer.concat([int32(params.length + 4), params]));
    let nonce, clientFirstBare, serverSignature;
    for (;;) {
      const m = await next();
      if (m.type === 'E') throw new Error(errorText(m.body));
      if (m.type === 'R') {
        const code = m.body.readInt32BE(0);
        if (code === 0) continue;
        if (code === 3) socket.write(msg('p', cstr(password)));
        else if (code === 5) {
          const salt = m.body.subarray(4, 8);
          const inner = createHash('md5').update(password + user).digest('hex');
          socket.write(msg('p', cstr('md5' + createHash('md5').update(Buffer.concat([Buffer.from(inner), salt])).digest('hex'))));
        } else if (code === 10) {
          nonce = randomBytes(18).toString('base64');
          clientFirstBare = `n=,r=${nonce}`;
          const first = Buffer.from('n,,' + clientFirstBare);
          socket.write(msg('p', Buffer.concat([cstr('SCRAM-SHA-256'), int32(first.length), first])));
        } else if (code === 11) {
          const serverFirst = m.body.subarray(4).toString();
          const a = Object.fromEntries(serverFirst.split(',').map(p => [p[0], p.slice(2)]));
          if (!a.r.startsWith(nonce)) throw new Error('SCRAM: nonce inválido');
          const salted = pbkdf2Sync(password, Buffer.from(a.s, 'base64'), Number(a.i), 32, 'sha256');
          const clientKey = createHmac('sha256', salted).update('Client Key').digest();
          const storedKey = createHash('sha256').update(clientKey).digest();
          const finalNoProof = `c=biws,r=${a.r}`;
          const authMessage = `${clientFirstBare},${serverFirst},${finalNoProof}`;
          const sig = createHmac('sha256', storedKey).update(authMessage).digest();
          const proof = Buffer.from(clientKey.map((b, i) => b ^ sig[i])).toString('base64');
          const serverKey = createHmac('sha256', salted).update('Server Key').digest();
          serverSignature = createHmac('sha256', serverKey).update(authMessage).digest('base64');
          socket.write(msg('p', Buffer.from(`${finalNoProof},p=${proof}`)));
        } else if (code === 12) {
          const v = m.body.subarray(4).toString();
          if (v !== `v=${serverSignature}`) throw new Error('SCRAM: assinatura do servidor inválida');
        } else throw new Error('Método de autenticação Postgres não suportado: ' + code);
        continue;
      }
      if (m.type === 'Z') break;
    }

    socket.write(msg('Q', cstr(sql)));
    let fields = [], rows = [], error = null;
    for (;;) {
      const m = await next();
      if (m.type === 'T') {
        const n = m.body.readInt16BE(0); let i = 2; fields = [];
        for (let k = 0; k < n; k++) { const end = m.body.indexOf(0, i); fields.push(m.body.subarray(i, end).toString()); i = end + 1 + 18; }
      } else if (m.type === 'D') {
        const n = m.body.readInt16BE(0); let i = 2; const row = {};
        for (let k = 0; k < n; k++) {
          const len = m.body.readInt32BE(i); i += 4;
          row[fields[k]] = len < 0 ? null : m.body.subarray(i, i + len).toString(); if (len > 0) i += len;
        }
        rows.push(row);
      } else if (m.type === 'E') error = new Error(errorText(m.body));
      else if (m.type === 'Z') break;
    }
    if (error) throw error;
    return { rows };
  } finally {
    clearTimeout(timer);
    try { socket.write(msg('X', Buffer.alloc(0))); } catch {}
    socket.end();
  }
}
