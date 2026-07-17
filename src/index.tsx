import { build } from "@build";
import { createServer } from "@server";
import { collectRoutes } from "@components/Router";
import { appEntry, isBuild } from "@constants/values";

const { default: router } = await import(appEntry);
const { routes, notFoundPath, layouts } = collectRoutes(router);

if (isBuild) await build(routes, notFoundPath, layouts);

export default createServer(routes, notFoundPath, layouts);
