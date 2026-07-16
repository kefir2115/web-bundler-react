import { isDev } from "@constants/values";
import {
  ElementProvider,
  renderHeadForSSR,
} from "@components/providers/ElementProvider";
import fs from "fs";
import type { ReactNode } from "react";

export function HtmlTemplate({
  page,
  isDev: isDevOverride,
}: {
  page: ReactNode;
  // isDev defaults to the real env-derived singleton; overridable only so
  // tests can exercise both branches without needing a fresh process per
  // process.env.DEV value.
  isDev?: boolean;
}) {
  const dev = isDevOverride ?? isDev;
  const script = dev
    ? fs.readFileSync("./src/pages/html/dev-script.js", "utf-8")
    : undefined;
  const headContent = renderHeadForSSR(page);

  return (
    <html>
      <ElementProvider>
        <head>
          {headContent}
          <link rel="stylesheet" href="/static/styles.css" />
          {script && (
            <script
              dangerouslySetInnerHTML={{
                __html: script,
              }}
            />
          )}
        </head>
        <body>
          <div id="root">{page}</div>

          <script src="/static/script.js" defer></script>
        </body>
      </ElementProvider>
    </html>
  );
}
