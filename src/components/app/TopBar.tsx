import { useNavigate } from "@tanstack/react-router";
import { Bell, LogOut, Search, User as UserIcon } from "lucide-react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useAuth } from "@/lib/auth-context";
import { useMode } from "@/lib/mode-context";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { AppDownloadButtons } from "@/components/app/AppDownloadButtons";

export function TopBar() {
  const { user, roles, signOut, isAdmin, hasRole } = useAuth();
  const navigate = useNavigate();
  const isFranchiseeOnly = hasRole("franchisee") && !isAdmin;

  const initials = (user?.email ?? "?")
    .split("@")[0]
    .slice(0, 2)
    .toUpperCase();

  const handleSignOut = async () => {
    await signOut();
    navigate({ to: "/" });
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border/40 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="flex h-14 items-center justify-between gap-3 px-4 md:px-6">
        <div className="flex items-center gap-3">
        <SidebarTrigger />
        {!isFranchiseeOnly && (
          <div className="hidden items-center gap-2 md:flex">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search leads, franchisees, tickets…"
              className="h-9 w-[180px] border-0 bg-card/40 focus-visible:ring-1 focus-visible:ring-gold/40 lg:w-[230px] 2xl:w-[300px]"
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <AppDownloadButtons compact />
        <ModeToggle />
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-4 w-4" />
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-gold" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-9 gap-2 px-2">
              <Avatar className="h-7 w-7 border border-gold/40">
                <AvatarFallback className="bg-gradient-gold text-xs text-background">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="hidden text-sm font-medium md:inline">
                {user?.email?.split("@")[0]}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel>
              <div className="flex flex-col">
                <span className="text-sm font-semibold">{user?.email}</span>
                <div className="mt-1 flex flex-wrap gap-1">
                  {roles.map((r) => (
                    <Badge key={r} variant="outline" className="border-gold/40 text-[10px] text-gold">
                      {r.replace("_", " ")}
                    </Badge>
                  ))}
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => navigate({ to: "/app/settings" })}>
              <UserIcon className="mr-2 h-4 w-4" /> Profile & settings
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut}>
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </div>
    </header>
  );
}

function ModeToggle() {
  const { mode, setMode, isTesting } = useMode();
  return (
    <div
      className={`hidden items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs md:flex ${
        isTesting ? "border-amber-500/50 bg-amber-500/10" : "border-emerald-500/40 bg-emerald-500/5"
      }`}
      title={isTesting ? "Testing mode — sandbox data, edits won't notify customers" : "Live mode — production data"}
    >
      <span className={`font-medium ${isTesting ? "text-amber-400" : "text-muted-foreground"}`}>Test</span>
      <Switch
        checked={mode === "live"}
        onCheckedChange={(v) => setMode(v ? "live" : "testing")}
      />
      <span className={`font-medium ${!isTesting ? "text-emerald-400" : "text-muted-foreground"}`}>Live</span>
    </div>
  );
}
