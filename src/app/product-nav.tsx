import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { Icon } from "./ui/glyph";

const primary = [
  ["Today", "/today"],
  ["Drafts", "/drafts"],
  ["Sent", "/sent"],
  ["Candidates", "/candidates"],
] as const;

export function ProductNav({current}:{current:"today"|"drafts"|"sent"|"candidates"|"system"}) {
  return <>{current!=="system"?<a className="skip-link" href="#workspace-content">Skip to content</a>:null}<nav className="nav product-nav" aria-label="Primary navigation">
    <Link className="brand" href="/today"><BrandMark className="brand-mark" size={28}/>NetworkPilot</Link>
    <div className="nav-meta">
      {primary.map(([label,href])=><Link key={href} href={href} aria-current={current===label.toLowerCase()?"page":undefined}>{label}</Link>)}
      <details className="support-menu"><summary aria-label="Support and diagnostics"><Icon name="system"/></summary><Link className="secondary-nav" href="/resumes">Resumes</Link><Link className="secondary-nav secondary-nav-system" href="/" aria-current={current==="system"?"page":undefined}>System</Link></details>
    </div>
  </nav></>;
}
