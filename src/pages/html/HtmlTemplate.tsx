import { config, isDev } from "@constants/values";
import {
  ElementProvider,
  renderHeadForSSR,
} from "@components/providers/ElementProvider";
import { withPublicPath } from "@utils/publicPath";
import fs from "fs";
import type { ReactNode } from "react";

export function HtmlTemplate({
  page,
  isDev: isDevOverride,
  script = { src: "/static/script.js" },
}: {
  page: ReactNode;
  // isDev defaults to the real env-derived singleton; overridable only so
  // tests can exercise both branches without needing a fresh process per
  // process.env.DEV value.
  isDev?: boolean;
  // Defaults to the single dev bundle; production build.tsx passes each
  // route's own hashed, split entry with module: true.
  script?: { src: string; module?: boolean };
}) {
  const dev = isDevOverride ?? isDev;
  const devScript = dev
    ? fs.readFileSync("./src/pages/html/dev-script.js", "utf-8")
    : undefined;
  const headContent = renderHeadForSSR(page);

  return (
    <html>
      <ElementProvider>
        <head>
          {headContent}
          <link rel="stylesheet" href={withPublicPath(config.build.publicPath, "/static/styles.css")} />
          {devScript && (
            <script
              dangerouslySetInnerHTML={{
                __html: devScript,
              }}
            />
          )}
        </head>
        <body>
          <div id="root">{page}</div>

          <script
            src={withPublicPath(config.build.publicPath, script.src)}
            type={script.module ? "module" : undefined}
            defer
          ></script>
        </body>
      </ElementProvider>
    </html>
  );
}
