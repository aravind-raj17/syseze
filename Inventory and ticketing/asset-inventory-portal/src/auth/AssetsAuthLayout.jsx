import Logo from '../components/Logo';
import { DesktopIcon, LaptopIcon, MobileIcon, MonitorIcon, NetworkIcon, PrinterIcon, ServerIcon, CctvIcon } from '../components/icons';

// Decorative "device wall" — the status mix echoes the inventory statuses.
const DEVICES = [
  { Icon: LaptopIcon, label: 'Laptops', status: 'Active' },
  { Icon: DesktopIcon, label: 'Desktops', status: 'Active' },
  { Icon: MonitorIcon, label: 'Monitors', status: 'Spare' },
  { Icon: ServerIcon, label: 'Servers', status: 'Active' },
  { Icon: PrinterIcon, label: 'Printers', status: 'In Repair' },
  { Icon: MobileIcon, label: 'Mobiles', status: 'Active' },
  { Icon: NetworkIcon, label: 'Network', status: 'Active' },
  { Icon: CctvIcon, label: 'CCTV', status: 'Spare' },
];
const DOT = { Active: 'bg-emerald-400', Spare: 'bg-sky-400', 'In Repair': 'bg-amber-400' };

// A fixed, barcode-looking stripe pattern (purely decorative).
const BARS = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 1, 2];

function AssetTag() {
  return (
    <div className="inv-tag w-64 rounded-xl bg-slate-50 p-4 text-slate-900 shadow-2xl shadow-black/40 ring-1 ring-black/5">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold tracking-[0.2em] text-teal-700">SYSEZE · ASSET TAG</p>
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
      </div>
      <p className="mt-2 font-mono text-xl font-bold tracking-wider">AST-0142</p>
      <p className="text-xs text-slate-500">Laptop · Assigned · Active</p>
      <div className="mt-3 flex h-9 items-stretch gap-[2px]" aria-hidden="true">
        {BARS.map((w, i) => <span key={i} className="bg-slate-900" style={{ width: w * 2 }} />)}
      </div>
      <p className="mt-1 font-mono text-[10px] tracking-[0.3em] text-slate-500">0142 · IT ASSET · 2026</p>
    </div>
  );
}

// Split-screen auth layout for assets.syseze.com — same form card slot as
// the service-desk layout, different story: inventory control.
export default function AssetsAuthLayout({ children }) {
  return (
    <div className="relative flex min-h-screen overflow-hidden">
      <div className="inv-backdrop">
        <div className="inv-glow inv-glow--teal" />
        <div className="inv-glow inv-glow--emerald" />
        <div className="inv-glow inv-glow--cyan" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-6xl grid-cols-1 items-center gap-10 px-4 py-10 lg:grid-cols-[1.15fr_1fr] lg:px-10">
        <section className="hidden flex-col gap-8 text-white lg:flex">
          <div className="flex items-center gap-3">
            <Logo className="h-12" />
            <div>
              <p className="text-lg font-semibold">SysEze</p>
              <p className="text-sm text-teal-200/80">Asset Inventory</p>
            </div>
          </div>

          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-300/25 bg-teal-400/10 px-3 py-1 text-xs font-medium tracking-wide text-teal-200">
              <span className="inv-dot h-1.5 w-1.5 rounded-full bg-emerald-400" /> Inventory control
            </span>
            <h1 className="mt-4 max-w-lg text-4xl leading-tight font-semibold tracking-tight">
              Every device,{' '}
              <span className="bg-linear-to-r from-teal-300 via-emerald-300 to-cyan-300 bg-clip-text text-transparent">accounted for.</span>
            </h1>
            <p className="mt-4 max-w-md text-slate-300">
              Laptops, servers, printers and the people who use them, tracked across every company we support.
            </p>
          </div>

          <div className="relative max-w-xl">
            <div className="inv-wall grid grid-cols-4 gap-3 rounded-2xl border border-teal-300/15 bg-teal-950/30 p-4 backdrop-blur">
              {DEVICES.map(({ Icon, label, status }, i) => (
                <div key={label} className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="flex items-center justify-between">
                    <Icon className="h-5 w-5 text-teal-200" />
                    <span className={`inv-dot h-2 w-2 rounded-full ${DOT[status]}`} style={{ animationDelay: `${i * 0.3}s` }} title={status} />
                  </div>
                  <span className="text-xs font-medium text-slate-200">{label}</span>
                </div>
              ))}
            </div>
            <div className="absolute -right-14 -bottom-28 hidden xl:block">
              <AssetTag />
            </div>
            <div className="mt-4 flex gap-5 text-xs text-slate-400">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Active</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sky-400" /> Spare</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-amber-400" /> In repair</span>
            </div>
          </div>
        </section>

        <section className="flex justify-center lg:justify-end">
          <div className="animate-fade-up w-full max-w-[420px] rounded-2xl border border-teal-300/15 bg-slate-950/75 p-8 text-slate-200 shadow-2xl shadow-black/50 backdrop-blur-xl">
            <div className="mb-6 flex items-center gap-3 lg:hidden">
              <Logo className="h-10" />
              <div>
                <p className="font-semibold text-white">SysEze</p>
                <p className="text-xs text-teal-200/80">Asset Inventory</p>
              </div>
            </div>
            {children}
          </div>
        </section>
      </div>
    </div>
  );
}
