import { CreatorBottomNav, CreatorSidebar } from '../components/CreatorNav';

/** The bottom bar on a phone, a sidebar from 768px up. The bar's clearance is padded by `PortalPage`, not here. */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="md:flex">
      <CreatorSidebar />
      <main className="min-w-0 flex-1">{children}</main>
      <CreatorBottomNav />
    </div>
  );
}
