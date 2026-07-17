import { Head } from "@components/Head";
import { Link } from "@components/Link";
import { useParams } from "@components/providers/RouteParamsProvider";

export function Posts() {
  const { year, month, day } = useParams<{ year: string; month?: string; day?: string }>();

  return (
    <div>
      <Head>
        <title>{`Posts: ${year} — SSR app!`}</title>
      </Head>
      <span>{`Posts for ${year}${month ? `/${month}` : ""}${day ? `/${day}` : ""}`}</span>
      <div>
        <Link to="/">Home</Link>
      </div>
    </div>
  );
}
