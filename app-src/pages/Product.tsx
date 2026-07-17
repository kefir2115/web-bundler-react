import { Head } from "@components/Head";
import { Link } from "@components/Link";
import { useParams } from "@components/providers/RouteParamsProvider";

export function Product() {
  const { id } = useParams<{ id: string }>();

  return (
    <div>
      <Head>
        <title>{`Product ${id} — SSR app!`}</title>
      </Head>
      <span>{`Viewing product #${id}`}</span>
      <div>
        <Link to="/">Home</Link>
      </div>
    </div>
  );
}
