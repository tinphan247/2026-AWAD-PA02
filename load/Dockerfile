# PA5 C4 load runner. Needs only network access to the deployment:
# no volume, no database, no repository checkout.
#
#   docker build -t leetkob-load load
#   docker run --rm -e LOAD_BASE_URL -e LOAD_TA_TOKEN -e LOAD_ACCOUNTS \
#     -e LOAD_OBSERVER_TOKEN leetkob-load > report.json
#
# `-e NAME` without a value copies NAME from the caller's shell, so secrets
# never appear on the command line. See load/README.md.
FROM node:24-alpine

WORKDIR /load
COPY package.json lib.js lab.js run.js ./
COPY fixtures ./fixtures

USER node
ENTRYPOINT ["node", "run.js"]
