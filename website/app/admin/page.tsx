import { env } from "cloudflare:workers";
import { requireChatGPTUser } from "../chatgpt-auth";
import { Footer, Header } from "@/components/shell";
import { Admin } from "@/components/admin";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requireChatGPTUser("/admin");
  if (
    !env.ADMIN_EMAIL ||
    user.email.toLowerCase() !== env.ADMIN_EMAIL.toLowerCase()
  ) {
    return (
      <>
        <Header />
        <main className="page-width access-page">
          <span className="section-kicker">OWNER ACCESS ONLY</span>
          <h1>This dashboard is private.</h1>
          <p>
            Your signed-in account does not have access to the owner dashboard.
          </p>
          <a className="button secondary" href="/">
            Back to the project
          </a>
        </main>
        <Footer />
      </>
    );
  }
  return <Admin />;
}
