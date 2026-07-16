import { build } from "@build";
import { createServer } from "@server";
import { collectRoutes } from "@components/Router";
import { appEntry, isBuild } from "@constants/values";

const { default: router } = await import(appEntry);
const routes = collectRoutes(router);

if (isBuild) await build(routes);

export default createServer(routes);
