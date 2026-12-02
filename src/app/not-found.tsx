import Link from "next/link";
import { ArrowLeft, Sparkles } from "lucide-react";

export default function NotFound() {
  return (
    <main className="not-found-page">
      <Link className="brand-lockup" href="/">
        <span className="brand-mark">C</span>
        <span>clipcraft<span className="brand-muted">studio</span></span>
      </Link>
      <section>
        <span className="section-kicker"><Sparkles size={13} /> LOST IN THE EDIT?</span>
        <h1>That page isn’t<br /><i>in the cut.</i></h1>
        <p>The link may be old, or the page may have moved. Let’s get you back to your studio.</p>
        <Link className="not-found-link" href="/"><ArrowLeft size={14} /> Back to ClipCraft Studio</Link>
      </section>
    </main>
  );
}
