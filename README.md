# Proud Little Baker

[![make.fun bounty](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![rank](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/aditisstillalive/mkfn-robot_bread/rank.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![reward](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/aditisstillalive/mkfn-robot_bread/reward.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)

Entry for the make.fun bounty **One Image: A Friendly Robot Trying to Bake Bread**.

A tiny, flour-dusted kitchen robot with a self-awarded blue rosette on its apron
hoists its first sourdough loaf up beside its head with both hands. The flat-bottomed loaf is
gloriously lopsided: one swollen side towers over the other, the score has torn into a gaping
blowout, and a PERFECT! flag is planted in the tall side.
On the counter, the open recipe book shows what the loaf was supposed to look like.

## Run

```
node main.ts            # Node 22.18+; writes /output/entry.png
OUT_DIR=out node main.ts
```

No dependencies and no network: everything is drawn by this repository's own code.

- `main.ts`: the scene (kitchen, props, robot, loaf, light) and the PNG write
- `src/raster.ts`: supersampled polygon rasterizer, gradients, noise, blur layers
- `src/letters.ts`: a small hand-lettered stroke font
- `src/png.ts`: PNG encoder over `node:zlib`

## License

MIT
