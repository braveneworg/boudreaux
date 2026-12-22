# A bundle is checked by starting it as a program

The Stripe webhook Lambda is one file bundled by esbuild. Once it used
Mongoose, its ES module bundle failed as it started: Mongoose and the MongoDB
driver are CommonJS, and esbuild answers their `require('crypto')` with
`Dynamic require of "crypto" is not supported`. Every spec was green, since
none runs the bundle. Deployed, it would have answered no purchase at all.

The first check of the bundle passed too. `node -e "import('./handler.mjs')"`
runs in a script that has `require` as a global, and the bundle found it there.

- Start a bundle the way production does, `node handler.js` or in the
  `public.ecr.aws/lambda/nodejs` image, never through `node -e`.
- After adding a package to a Lambda, run its real build: `sam build` works
  without AWS credentials. `stripe-webhook/src/bundle.spec.ts` starts the
  bundle on every run.
