import { Head } from "@components/Head";
import { useParams } from "@components/providers/RouteParamsProvider";

// No "Home" link needed here — <Route layout={SiteLayout}> already wraps
// this page with the shared nav that has one.
export function Docs() {
  const { rest } = useParams<{ rest: string }>();

  return (
    <div>
      <Head>
        <title>{`Docs: ${rest} — SSR app!`}</title>
      </Head>
      <span>{`Docs page for "${rest}"`}</span>
    </div>
  );
}
