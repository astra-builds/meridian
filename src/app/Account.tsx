/* Your own password. */
import { useState } from "react";
import { Panel } from "../components/panels";
import { NewPassword } from "./Gate";

export default function Account({ username, name }: { username: string; name: string }) {
  const [saved, setSaved] = useState(0);
  return (
    <div className="mx-auto max-w-[460px]">
      <Panel title="Your password" kicker={`${name} · ${username}`}>
        {saved > 0 && (
          <p role="status" className="mb-4 border-l-2 border-ok pl-3 text-[13px]">
            Password changed. Anywhere else you were signed in is signed out.
          </p>
        )}
        <NewPassword key={saved} username={username} done={() => setSaved((n) => n + 1)} />
      </Panel>
    </div>
  );
}
