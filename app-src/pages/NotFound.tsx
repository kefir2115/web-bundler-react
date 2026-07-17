import { Head } from "@components/Head";
import { Link } from "@components/Link";

export function NotFound() {
  return (
    <div>
      <Head>
        <title>Page not found — SSR app!</title>
      </Head>
      <span>Page not found.</span>
      <div>
        <Link to="/">Home</Link>
      </div>
    </div>
  );
}
