import {DurableObject} from 'cloudflare:workers';
import {normaliseList, validEdit, applyEdit} from './operations.mjs';

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname;
    const match = /^\/list\/([0-9a-f]{32})$/.exec(path);
    if (!match) return new Response('Page not found', {status:404});
    if (request.headers.get('Origin') !== 'https://frompaulxam-gif.github.io') return new Response('Origin not allowed', {status:403});
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', {status:426});
    return env.LISTS.get(env.LISTS.idFromName(match[1])).fetch(request);
  }
};

export class PrintList extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = ctx.storage.sql;
    this.db.exec('CREATE TABLE IF NOT EXISTS current_list (id INTEGER PRIMARY KEY, body TEXT NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS applied (id TEXT PRIMARY KEY)');
  }
  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    return new Response(null, {status:101, webSocket:client});
  }
  read() {
    const [row] = this.db.exec('SELECT body FROM current_list WHERE id = 1').toArray();
    return row ? JSON.parse(row.body) : null;
  }
  write(state) {
    this.db.exec('INSERT OR REPLACE INTO current_list VALUES (1, ?)', JSON.stringify(state));
  }
  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 16384) return ws.close(1009,'Message too large');
    let msg;
    try { msg=JSON.parse(raw); } catch { return ws.close(1003,'Invalid message'); }
    if (msg?.type === 'join') {
      let state=this.read();
      if (!state) {state=normaliseList(msg.seed);this.write(state);}
      ws.serializeAttachment({joined:true});
      const ids=Array.isArray(msg.ids)?msg.ids.slice(0,128):[];
      const seen=ids.filter(id=>typeof id==='string' && this.db.exec('SELECT 1 FROM applied WHERE id=?',id).toArray().length);
      ws.send(JSON.stringify({state,ready:true,seen}));
      return;
    }
    if (!ws.deserializeAttachment()?.joined || msg?.type !== 'edit' || !validEdit(msg.edit)) return ws.close(1008,'Invalid edit');
    const edit=msg.edit;
    let changed=false;
    const state=this.ctx.storage.transactionSync(() => {
      const list=this.read();
      if (!this.db.exec('SELECT 1 FROM applied WHERE id=?',edit.id).toArray().length) {
        applyEdit(list,edit);this.write(list);
        this.db.exec('INSERT INTO applied VALUES (?)',edit.id);
        changed=true;
      }
      return list;
    });
    const payload=JSON.stringify({state,ack:edit.id});
    for (const peer of changed?this.ctx.getWebSockets():[ws]) {
      if (peer.deserializeAttachment()?.joined) {try {peer.send(payload);} catch {}}
    }
  }
  webSocketClose(ws, code) {try {ws.close(code===1000?1000:1001);} catch {}}
}
