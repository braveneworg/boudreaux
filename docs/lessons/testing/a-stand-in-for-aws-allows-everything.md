# A stand-in for AWS allows everything

A local server that answers for S3, SES or Lambda takes every request it
understands. It knows no policy, so a run against it proves that the code
works and says nothing of whether the key may do what the code asks.

## What failed

The board bot re-encodes pictures on the operator's machine, with the site's
key, and was tried for hours against a stand-in for S3. In AWS only the
re-encode Lambda's role may write to `copies/` in the uploads bucket: its
policy in `submission-reencoder/template.yaml` gives the site read and delete
there, and says why. Every picture and clip of the first live run could have
been refused, each after a wait of 90 seconds. The review found it by reading
the template.

## Rules

- When code that ran under one AWS identity is run under another, compare
  each call it makes with the policy of the new one, in the `template.yaml`
  that owns the bucket or the function.
- A tool that goes live after a trial on stand-ins tries each permission once,
  on something small that it deletes, before it writes anything that counts.
  `scripts/board-bot/run/storage-check.ts` does.
