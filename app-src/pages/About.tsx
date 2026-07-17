import { Head } from "@components/Head";

// No "Home" link needed here — <Route layout={SiteLayout}> already wraps
// this page with the shared nav that has one.
export function About() {
  return (
    <div>
      <Head>
        <title>About — SSR app!</title>
      </Head>
      <span>This is the about page.</span>
    </div>
  );
}
