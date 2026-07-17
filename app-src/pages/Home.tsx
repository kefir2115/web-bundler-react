import { Head } from "@components/Head";
import { useState } from "react";

export function Home() {
  const [counter, setCounter] = useState(0);

  function increment() {
    setCounter((prev) => prev + 1);
  }

  return (
    <div>
      <Head>
        <title>SSR app!</title>
      </Head>
      <span>Hi from SSR!</span>
      <div onClick={increment}>{`Click me (${counter})`}</div>
      <img src="/image.png" alt="not loading" />
      <div>
        <a href="/about">About</a>
      </div>
      <div>
        <a href="/product/1">Product 1</a>
      </div>
    </div>
  );
}
