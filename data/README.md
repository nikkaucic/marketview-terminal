# snapshot.json

Written by the engine, not by this app.

```bash
cd investing-terminal                           # the private engine repo
python -m apps.cli.crossover --refresh          # the 200DMA cache
python -m apps.web.snapshot                     # writes <site>/data/snapshot.json
cd <site> && git commit -am "refresh snapshot" && git push
```

## Why the data is committed rather than fetched

The panels above the crossover study read a 41MB point-in-time evidence store
and eleven sealed investment contracts. None of that can live on a serverless
host: the filesystem is ephemeral, so any write would vanish, and for a project
whose whole premise is a research record that cannot lie to you later, silently
losing writes is worse than not deploying at all.

So the engine stays on the machine that holds the record, and exports the
figures it has already sealed. What ships is a rendering of decisions that were
made before this app existed.

`builtAt` is when the export ran. Every panel fed by this file is a snapshot as
of that moment and says so on the page — a page that cannot say when it was
built is a stale one wearing a current one's clothes.

The crossover study is the exception: it is fetched live from Yahoo and cached
for an hour, because it needs no key and no evidence store.
