import React, { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bike,
  Boxes,
  CalendarCheck,
  ChevronRight,
  ClipboardList,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Milk,
  Moon,
  Package,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Tag,
  TrendingDown,
  Truck,
  UserCog,
  Users,
  Wallet,
  X,
  AlertTriangle,
} from 'lucide-react';
import { useAuth, UserRole } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { cn } from '@/lib/format';
import { Badge } from './ui/Primitives';

interface NavItem {
  label: string;
  to: string;
  icon: React.FC<{ className?: string }>;
  roles: UserRole[];
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { group: 'Overview', label: 'Dashboard', to: '/', icon: LayoutDashboard, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Sales', label: 'POS (Walk-in)', to: '/pos', icon: ShoppingCart, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Sales', label: 'Additional Purchase', to: '/additional-purchase', icon: ShoppingBag, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Customers', label: 'Customers', to: '/customers', icon: Users, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Customers', label: 'Plans', to: '/plans', icon: ClipboardList, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Customers', label: 'Subscriptions', to: '/subscriptions', icon: CalendarCheck, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Deliveries', label: 'Delivery Schedule', to: '/deliveries', icon: Truck, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Deliveries', label: 'My Deliveries', to: '/my-deliveries', icon: Bike, roles: ['DELIVERY', 'ADMIN', 'MANAGER'] },
  { group: 'Deliveries', label: 'Delivery Performance', to: '/delivery-performance', icon: BarChart3, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Billing', label: 'Monthly Bills', to: '/bills', icon: Receipt, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Billing', label: 'Outstanding Balances', to: '/outstanding', icon: Wallet, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Inventory', label: 'Inventory Status', to: '/inventory', icon: Boxes, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Inventory', label: 'Low Stock Alerts', to: '/low-stock', icon: AlertTriangle, roles: ['ADMIN', 'MANAGER', 'CASHIER'] },
  { group: 'Inventory', label: 'Stock Ledger', to: '/stock-ledger', icon: History, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Inventory', label: 'Purchases', to: '/purchases', icon: ShoppingBag, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Catalog', label: 'Products', to: '/products', icon: Package, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Catalog', label: 'Categories', to: '/categories', icon: Tag, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Catalog', label: 'Price History', to: '/price-history', icon: History, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Catalog', label: 'Suppliers', to: '/suppliers', icon: Truck, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Finance', label: 'Expenses', to: '/expenses', icon: TrendingDown, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Finance', label: 'Reports Hub', to: '/reports', icon: FileSpreadsheet, roles: ['ADMIN', 'MANAGER'] },
  { group: 'Admin', label: 'Users', to: '/users', icon: UserCog, roles: ['ADMIN'] },
];

const BREADCRUMB_LABELS: Record<string, string> = {
  pos: 'POS (Walk-in)',
  'additional-purchase': 'Additional Purchase',
  customers: 'Customers',
  plans: 'Plans',
  subscriptions: 'Subscriptions',
  deliveries: 'Delivery Schedule',
  'my-deliveries': 'My Deliveries',
  'delivery-performance': 'Delivery Performance',
  bills: 'Bills',
  outstanding: 'Outstanding Balances',
  inventory: 'Inventory',
  'low-stock': 'Low Stock Alerts',
  'stock-ledger': 'Stock Ledger',
  purchases: 'Purchases',
  products: 'Products',
  categories: 'Categories',
  'price-history': 'Price History',
  suppliers: 'Suppliers',
  expenses: 'Expenses',
  reports: 'Reports Hub',
  users: 'Users',
};

export function Layout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return null;

  const visibleItems = NAV_ITEMS.filter((i) => i.roles.includes(user.role));
  const grouped = visibleItems.reduce<Record<string, NavItem[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const segments = location.pathname.split('/').filter(Boolean);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const renderNav = () => (
    <nav className="flex-1 overflow-y-auto px-3 py-4">
      {Object.entries(grouped).map(([group, items]) => (
        <div key={group} className="mb-4">
          <div className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {group}
          </div>
          <div className="space-y-0.5">
            {items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/'}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-foreground/80 hover:bg-accent hover:text-accent-foreground',
                    )
                  }
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r bg-card lg:flex">
        <Link to={user.role === 'DELIVERY' ? '/my-deliveries' : user.role === 'CASHIER' ? '/pos' : '/'} className="flex h-16 items-center gap-2.5 border-b px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
            <Milk className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold leading-tight tracking-tight">DSMS</div>
            <div className="text-[11px] text-muted-foreground">Pure Dairy Shop</div>
          </div>
        </Link>
        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-card shadow-xl">
            <div className="flex h-16 items-center justify-between border-b px-4">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                  <Milk className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold">DSMS</span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-md p-1.5 hover:bg-muted"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNav()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-card/90 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-md p-2 hover:bg-muted lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex">
              <span className="font-medium text-foreground">DSMS</span>
              {segments.length === 0 ? (
                <>
                  <ChevronRight className="h-3.5 w-3.5" />
                  <span>Dashboard</span>
                </>
              ) : (
                segments.map((seg, i) => (
                  <React.Fragment key={seg + i}>
                    <ChevronRight className="h-3.5 w-3.5" />
                    <span className={i === segments.length - 1 ? 'font-medium text-foreground' : ''}>
                      {BREADCRUMB_LABELS[seg] ?? ( /^\d+$/.test(seg) ? `#${seg}` : seg )}
                    </span>
                  </React.Fragment>
                ))
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Toggle theme"
              title={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <div className="hidden text-right sm:block">
              <div className="text-xs font-semibold leading-tight">{user.full_name}</div>
              <div className="mt-0.5">
                <Badge variant="green" className="px-2 py-0 text-[10px]">
                  {user.role}
                </Badge>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
