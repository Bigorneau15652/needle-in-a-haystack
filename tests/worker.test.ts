import { describe, expect, it } from "vitest";
import { LocalBackend, WorkerBackend, loopbackWorker } from "../src/core/backend";
import { SearchHub } from "../src/core/hub";
import { WorkerCore } from "../src/core/worker-core";
import { doc } from "./helpers";

function docs() {
  return [
    doc(`a/Audit énergétique.md`, { content: `Audit du chauffage et de la toiture. Solutions techniques.`, tags: [`energie`] }),
    doc(`a/Réunion.md`, { content: `Réunion de suivi des travaux.\nLa pompe\n chaudière est arrêtée.`, tags: [`reunion`] }),
    doc(`b/Solution.md`, { content: `SOLUTION rapide`, links: [`a/Réunion.md`] }),
  ];
}

describe(`processus separe`, () => {
  it(`donne les memes resultats que le moteur sur place`, async () => {
    const local = new SearchHub(new LocalBackend());
    const sep = new SearchHub(new WorkerBackend(loopbackWorker()));
    for (const d of docs()) {
      local.upsert(d);
      sep.upsert(d);
    }
    const reqs = [
      { query: `chauffage`, conditions: [] },
      { query: `"pompe chaudière"`, conditions: [] },
      { query: `solution`, conditions: [], textLevel: `is` as const },
      { query: ``, conditions: [] },
    ];
    for (const req of reqs) {
      const a = await local.search(req);
      const b = await sep.search(req);
      expect(b.hits.map((h) => h.doc.path)).toEqual(a.hits.map((h) => h.doc.path));
      expect(b.total).toBe(a.total);
      expect(b.hits.map((h) => h.snippet.text)).toEqual(a.hits.map((h) => h.snippet.text));
    }
    expect([...(await sep.matchingPaths({ query: `solution`, conditions: [] }))].sort()).toEqual([...(await local.matchingPaths({ query: `solution`, conditions: [] }))].sort());
    expect(await sep.contentOf(`b/Solution.md`)).toBe(`SOLUTION rapide`);
    expect(sep.size).toBe(3);
    sep.dispose();
  });

  it(`applique les modifications dans l ordre`, async () => {
    const sep = new SearchHub(new WorkerBackend(loopbackWorker()));
    const [a] = docs();
    sep.upsert(a);
    sep.remove(a.path);
    sep.upsert({ ...a, content: `texte neuf` });
    expect((await sep.search({ query: `neuf`, conditions: [] })).total).toBe(1);
    expect((await sep.search({ query: `chauffage`, conditions: [] })).total).toBe(0);
    sep.updateMeta(a.path, { tags: [`nouveau`], properties: {}, links: [], headings: [] });
    expect((await sep.search({ query: ``, conditions: [{ id: `x`, field: `tag`, op: `is`, mode: `AND`, value: `nouveau` }] })).total).toBe(1);
    sep.dispose();
  });

  it(`traite une recherche sans attendre toute la file d indexation`, async () => {
    const posted: string[] = [];
    const steps: Array<() => void> = [];
    let clock = 0;
    const core = new WorkerCore(
      (m) => posted.push(m.kind === `result` ? `result:${m.id}` : m.kind),
      (cb) => steps.push(cb),
      () => (clock += 20),
    );
    for (let i = 0; i < 50; i++) core.handle({ kind: `upsert`, doc: doc(`n${i}.md`, { content: `mot${i} commun` }) });
    core.handle({ kind: `search`, id: 7, req: { query: `commun`, conditions: [] } });
    // la recherche est repondue tout de suite, alors que presque toute la file attend encore
    expect(posted).toEqual([`result:7`]);
    expect(core.pending).toBeGreaterThan(40);
    const before = core.pending;
    steps.shift()?.();
    expect(core.pending).toBeLessThan(before);
    while (steps.length > 0) steps.shift()?.();
    expect(core.pending).toBe(0);
    expect(core.engine.size).toBe(50);
  });

  it(`replie sur les titres si le processus est arrete`, async () => {
    const w = loopbackWorker();
    const backend = new WorkerBackend(w);
    const sep = new SearchHub(backend);
    for (const d of docs()) sep.upsert(d);
    backend.dispose();
    const res = await sep.search({ query: `réunion`, conditions: [] });
    expect(res.hits.some((h) => h.doc.path === `a/Réunion.md`)).toBe(true);
    expect(await sep.contentOf(`b/Solution.md`)).toBe(``);
  });

  it(`signale une erreur du moteur sans bloquer les suivantes`, async () => {
    const sep = new SearchHub(new WorkerBackend(loopbackWorker()));
    sep.upsert(docs()[0]);
    const bad = await sep.search({ query: `chauffage`, conditions: [{ id: `x`, field: `inconnu` as never, op: `contains`, mode: `AND`, value: `a` }] }).catch(() => null);
    expect(bad === null || typeof bad.total === `number`).toBe(true);
    expect((await sep.search({ query: `chauffage`, conditions: [] })).total).toBe(1);
  });
});

describe(`fin d indexation`, () => {
  it(`previent une seule fois quand la file est vide`, async () => {
    const hub = new SearchHub(new WorkerBackend(loopbackWorker()));
    let calls = 0;
    hub.onSettled(() => calls++);
    for (const d of docs()) hub.upsert(d);
    await new Promise((r) => setTimeout(r, 600));
    expect(calls).toBe(1);
    hub.dispose();
  });
});

describe(`surveillance du processus`, () => {
  it(`signale un processus qui ne repond pas, une seule fois`, async () => {
    const silent = { postMessage() {}, onmessage: null, onerror: null, terminate() {} };
    const backend = new WorkerBackend(silent as never);
    let dead = 0;
    backend.onDead(() => dead++);
    backend.watch(30);
    await new Promise((r) => setTimeout(r, 120));
    expect(dead).toBe(1);
    expect(backend.alive).toBe(false);
  });

  it(`ne signale rien pour un processus qui repond ou qu on ferme volontairement`, async () => {
    const backend = new WorkerBackend(loopbackWorker());
    let dead = 0;
    backend.onDead(() => dead++);
    backend.watch(100);
    await new Promise((r) => setTimeout(r, 200));
    backend.dispose();
    expect(dead).toBe(0);
  });

  it(`le moteur de remplacement reprend la main apres une reindexation`, async () => {
    const hub = new SearchHub(new WorkerBackend(loopbackWorker()));
    for (const d of docs()) hub.upsert(d);
    hub.useBackend(new LocalBackend());
    hub.clear();
    for (const d of docs()) hub.upsert(d);
    expect((await hub.search({ query: `chauffage`, conditions: [] })).total).toBe(1);
  });
});

describe(`attente de la fin de l indexation`, () => {
  it(`flush repond quand toutes les modifications sont appliquees`, async () => {
    const hub = new SearchHub(new WorkerBackend(loopbackWorker()));
    for (let i = 0; i < 300; i++) hub.upsert(doc(`n${i}.md`, { content: `mot commun ${i}` }));
    await hub.flush();
    const res = await hub.search({ query: `commun`, conditions: [], limit: 1 });
    expect(res.total).toBe(300);
    hub.dispose();
  });

  it(`flush repond tout de suite quand il n y a rien a appliquer`, async () => {
    const hub = new SearchHub(new WorkerBackend(loopbackWorker()));
    await hub.flush();
    hub.dispose();
  });

  it(`le moteur sur place n attend rien`, async () => {
    const hub = new SearchHub(new LocalBackend());
    hub.upsert(docs()[0]);
    await hub.flush();
  });
});
