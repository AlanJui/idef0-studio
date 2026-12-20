import { Idef0Studio } from "@/components/idef0/idef0-studio";
import pkg from "../../package.json";

export default function HomePage() {
  return (
    <main className="idef0-shell">
      <header className="hero">
        <div className="brand-row">
          <h1 className="brand">IDEF0 Studio</h1>
          <span className="brand-version">v{pkg.version}</span>
        </div>
        <p className="lede">
          系統分析與功能解構：先把系統看成黑箱，再拆成子功能，並用左輸入、上控制、右輸出、下機制檢查因果關係。
        </p>
      </header>
      <Idef0Studio />
    </main>
  );
}
