/** The whole "tell your relative" flow over HTTP (dev server with AUTH_SECRET) */
import assert from "node:assert/strict";
import { applyOps, emptyFamily } from "../src/lib/family";

const BASE = process.env.BASE ?? "http://localhost:3100";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
class Client {
  cookie = "";
  async call(path: string, method = "GET", body?: unknown) {
    const r = await fetch(BASE + path, { method, headers: { "content-type": "application/json", "user-agent": UA, ...(this.cookie ? { cookie: this.cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get("set-cookie"); if (sc) this.cookie = sc.split(";")[0]!;
    return { status: r.status, body: (await r.json().catch(() => ({}))) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
  async signIn(email: string, name: string, phone: string) {
    const s = await this.call("/api/auth/start", "POST", { email });
    const v = await this.call("/api/auth/verify", "POST", { email, code: s.body.devCode, name, phone, consent: true });
    assert.equal(v.status, 200, JSON.stringify(v.body));
  }
}
(async () => {
  const t = String(Date.now()).slice(-8);
  const owner = new Client(), other = new Client(), relative = new Client();
  await owner.signIn(`owner.${t}@example.com`, "Rohan Jha", `+9197${t}`);
  await other.signIn(`other.${t}@example.com`, "Someone Else", `+9198${t}`);

  const fam = applyOps(emptyFamily(), [
    { op: "add_person", ref: "me", name_roman: "Rohan Jha", gender: "male", birth: "1980" },
    { op: "add_person", ref: "gf", name_roman: "Shivnath Jha", gender: "male", birth: "1920", death: "1995", relation: { type: "father_of", to: "me" } },
    { op: "add_person", ref: "u", name_roman: "Ramesh Jha", name_dev: "रमेश झा", nickname: "Munna", gender: "male", status: "living", birth: "1955-03-14", place: "Darbhanga", notes: "Teaches maths", gotra: { roman: "Shandilya" }, mool: { roman: "Sarisab" }, whatsapp: "+919800000001", relation: { type: "child_of", to: "gf" } },
    { op: "add_person", ref: "u2", name_roman: "Suresh Jha", gender: "male", status: "living", relation: { type: "child_of", to: "gf" } },
  ]).family;
  const created = await owner.call("/api/trees", "POST", { family: fam }); assert.equal(created.status, 200, JSON.stringify(created.body));
  const id = created.body.id as string;
  const treeNow = async () => (await owner.call(`/api/trees/${id}`)).body;
  const uid = (name: string) => fam.persons.find((p) => p.name_roman === name)!.id;

  // the list: living relatives only, nobody told yet
  const list = await owner.call(`/api/trees/${id}/notices`); assert.equal(list.status, 200);
  const names = list.body.items.map((i: { person_id: string }) => i.person_id);
  assert.ok(names.includes(uid("Ramesh Jha")) && names.includes(uid("Suresh Jha")) && !names.includes(uid("Shivnath Jha")), "the deceased are not on the list");
  assert.ok(list.body.items.every((i: { state: string }) => i.state === "none"));
  assert.equal((await other.call(`/api/trees/${id}/notices`)).status, 404, "someone else cannot see it");

  // making a link: only for a living relative, only for people with access
  assert.equal((await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Shivnath Jha") })).status, 400, "deceased");
  assert.equal((await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Rohan Jha") })).status, 400, "yourself");
  assert.equal((await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: "p99" })).status, 400);
  assert.equal((await other.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Ramesh Jha") })).status, 404);
  assert.equal((await relative.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Ramesh Jha") })).status, 404);
  const made = await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Ramesh Jha") });
  assert.equal(made.status, 200, JSON.stringify(made.body)); assert.equal(made.body.by, "Rohan Jha"); assert.match(made.body.path, new RegExp(`^/entry/${id}\\?n=[A-Za-z0-9_-]{20,}$`));
  const n1 = new URL("http://x" + made.body.path).searchParams.get("n")!;
  assert.equal((await owner.call(`/api/trees/${id}/notices`)).body.items.find((i: { person_id: string }) => i.person_id === uid("Ramesh Jha")).state, "told");

  // the relative opens the link: no sign-in, sees their own details only
  assert.equal((await relative.call(`/api/entry/${id}?n=wrong-wrong-wrong-wrong`)).status, 404);
  assert.equal((await relative.call(`/api/entry/${id}`)).status, 404);
  assert.equal((await relative.call(`/api/entry/nope?n=${n1}`)).status, 404, "the link belongs to one tree");
  const page = await relative.call(`/api/entry/${id}?n=${n1}`); assert.equal(page.status, 200);
  assert.equal(page.body.by, "Rohan Jha"); assert.equal(page.body.person.name_roman, "Ramesh Jha"); assert.equal(page.body.person.nickname, "Munna"); assert.equal(page.body.person.phone_hint, "•••• 001"); assert.equal(page.body.response, null);
  assert.ok(!JSON.stringify(page.body).includes("Suresh") && !JSON.stringify(page.body).includes("919800000001") && !JSON.stringify(page.body).includes("Rohan Jha's"), "nobody else's details");

  // a new link cancels the old one
  const again = await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Ramesh Jha") });
  const n2 = new URL("http://x" + again.body.path).searchParams.get("n")!;
  assert.equal((await relative.call(`/api/entry/${id}?n=${n1}`)).status, 404, "old link stops working"); assert.equal((await relative.call(`/api/entry/${id}?n=${n2}`)).status, 200);

  // confirm, then correct
  assert.equal((await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "confirm" })).status, 200);
  assert.equal((await owner.call(`/api/trees/${id}/notices`)).body.items.find((i: { person_id: string }) => i.person_id === uid("Ramesh Jha")).state, "confirmed");
  assert.equal((await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "update", edit: { birth: "14 March 1955" } })).status, 400);
  assert.equal((await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "update", edit: { name_roman: "" } })).status, 400);
  assert.equal((await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "bogus" })).status, 400);
  const upd = await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "update", edit: { nickname: "Munna bhaiya", place: "Madhubani", birth: "1956" } });
  assert.equal(upd.status, 200, JSON.stringify(upd.body)); assert.equal(upd.body.person.place, "Madhubani");
  let tree = await treeNow(); let u = tree.family.persons.find((p: { id: string }) => p.id === uid("Ramesh Jha"));
  assert.equal(u.nickname, "Munna bhaiya"); assert.equal(u.birth, "1956"); assert.equal(u.name_roman, "Ramesh Jha"); assert.equal(tree.family.persons.find((p: { id: string }) => p.id === uid("Suresh Jha")).place, undefined);
  assert.equal((await owner.call(`/api/trees/${id}/notices`)).body.items.find((i: { person_id: string }) => i.person_id === uid("Ramesh Jha")).state, "updated");

  // "remove me": the card is emptied, the structure stays, the creator can see what happened
  const rm = await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "remove"}); assert.equal(rm.status, 200, JSON.stringify(rm.body));
  tree = await treeNow(); u = tree.family.persons.find((p: { id: string }) => p.id === uid("Ramesh Jha"));
  assert.equal(u.name_roman, "Private person 1"); assert.equal(u.private, true); assert.equal(u.gender, "male");
  for (const k of ["name_dev", "nickname", "birth", "place", "notes", "gotra", "mool", "whatsapp", "photo", "links"]) assert.ok(k === "name_dev" ? u[k] === "निजी व्यक्ति 1" : u[k] === undefined, `${k} is gone`);
  assert.equal(tree.family.rels.length, fam.rels.length); assert.ok(!JSON.stringify(tree).includes("Madhubani") && !JSON.stringify(tree).includes("Munna") && !JSON.stringify(tree).includes("919800000001"));
  assert.match(JSON.stringify(tree.activity), /Private person 1/); assert.ok(!JSON.stringify(tree.activity).includes("Ramesh"));
  const stateList = (await owner.call(`/api/trees/${id}/notices`)).body.items.find((i: { person_id: string }) => i.person_id === uid("Ramesh Jha")); assert.equal(stateList.state, "removed");
  assert.equal((await relative.call(`/api/entry/${id}?n=${n2}`)).body.removed, true, "the page says it is done");
  assert.equal((await relative.call(`/api/entry/${id}`, "POST", { n: n2, action: "update", edit: { place: "Back" } })).body.removed, true, "no more changes to a private card");
  assert.equal((await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Ramesh Jha") })).status, 400, "a private card cannot be told again");

  // the creator's own copy cannot bring the details back, nor make someone private
  const stale = structuredClone(fam); stale.persons.find((p) => p.name_roman === "Suresh Jha")!.private = true;
  const put = await owner.call(`/api/trees/${id}`, "PUT", { baseRev: tree.rev, family: stale }); assert.equal(put.status, 200, JSON.stringify(put.body));
  tree = await treeNow(); u = tree.family.persons.find((p: { id: string }) => p.id === uid("Ramesh Jha"));
  assert.equal(u.name_roman, "Private person 1"); assert.equal(u.place, undefined, "stale browser copy cannot restore the details");
  assert.equal(tree.family.persons.find((p: { id: string }) => p.id === uid("Suresh Jha")).private, undefined, "a browser cannot make someone private");
  // a second removal gets the next number
  const m3 = await owner.call(`/api/trees/${id}/notices`, "POST", { person_id: uid("Suresh Jha") }); const n3 = new URL("http://x" + m3.body.path).searchParams.get("n")!;
  assert.equal((await relative.call(`/api/entry/${id}`, "POST", { n: n3, action: "remove" })).status, 200);
  assert.equal((await treeNow()).family.persons.find((p: { id: string }) => p.id === uid("Suresh Jha")).name_roman, "Private person 2");

  // a shared view-only link shows the card as it is
  console.log("notice api ok");
})().catch((e) => { console.error(e); process.exit(1); });
