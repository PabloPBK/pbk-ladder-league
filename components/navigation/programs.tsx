
"use client";







const iconPaths: Record<string, string> = {"gift":"M3 8h18v4H3z M5 12v9h14v-9 M12 8v13 M12 8H8.5a2.5 2.5 0 1 1 2.3-3.5L12 8h3.5a2.5 2.5 0 1 0-2.3-3.5z","home":"M3 10l9-7 9 7v11h-6v-7H9v7H3z","trophy":"M8 3h8v7a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 14v5 M8 21h8","settings":"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2","users":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8","activity":"M2 12h5l3-8 4 16 3-8h5","monitor":"M3 4h18v13H3z M12 17v4 M8 21h8","trend":"M3 17l6-6 4 4 8-10 M15 5h6v6","book":"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15","calendar":"M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18","palette":"M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-3-4-6-9-6z M7 9h.01 M11 6h.01 M16 7h.01 M6 14h.01","clipboard":"M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 12h8 M8 16h8","graduation":"M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v7","chart":"M3 3v18h18 M7 17v-5 M12 17V8 M17 17V4","user":"M4 21v-2a8 8 0 0 1 16 0v2 M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8","mail":"M3 5h18v14H3z M3 6l9 7 9-7","star":"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z","clock":"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2","refresh":"M20 8a8 8 0 0 0-14-3L3 8 M3 3v5h5 M4 16a8 8 0 0 0 14 3l3-3 M21 21v-5h-5","menu":"M3 6h18 M3 12h18 M3 18h18","close":"M6 6l12 12 M18 6L6 18","down":"M6 9l6 6 6-6","right":"M9 6l6 6-6 6"};

export function NavIcon({ name, small = false }: { name: string; small?: boolean }) {
  return <svg aria-hidden="true" className={small ? "h-4 w-4 shrink-0" : "h-[22px] w-[22px] shrink-0"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name] ?? iconPaths.home} /></svg>;
}

type NavLink = {
  href: string;
  label: string;
  icon: string;
};

type NavGroup = {
  id: string;
  label: string;
  icon: string;
  links: NavLink[];
};

export const groups: NavGroup[] = [
  {
    id: "general",
    label: "General",
    icon: "home",
    links: [
      {
        href: "/",
        label: "Operations Hub",
        icon: "home",
      },
    ],
  },
  {
    id: "league",
    label: "League Management",
    icon: "trophy",
    links: [],
  },
  {
    id: "facility",
    label: "Facility Operations",
    icon: "calendar",
    links: [
      {
        href: "/admin/gift-certificates",
        label: "Gift Certificates",
        icon: "gift",
      },
      {
        href: "/admin/facility-schedule",
        label: "Daily Schedule Manager",
        icon: "calendar",
      },
      {
        href: "/admin/facility-schedule/announcements",
        label: "Public Announcements",
        icon: "clipboard",
      },
      {
        href: "/admin/facility-schedule/colors",
        label: "Wristband Colors",
        icon: "palette",
      },
      {
        href: "/admin/open-play-no-shows",
        label: "Open-play no-shows",
        icon: "clipboard",
      },
      {
        href: "/admin/tv-manager",
        label: "TV Display Manager",
        icon: "monitor",
      },
    ],
  },
  {
    id: "pb101",
    label: "PB101+ Guest Journey",
    icon: "graduation",
    links: [
      {
        href: "/admin/pb101",
        label: "PB101+ Dashboard",
        icon: "chart",
      },
      {
        href: "/admin/pb101/guests",
        label: "Guest Registration",
        icon: "user",
      },
      {
        href: "/admin/pb101/attendance",
        label: "Daily Attendance",
        icon: "calendar",
      },
      {
        href: "/admin/pb101/emails",
        label: "Automated Emails",
        icon: "mail",
      },
      {
        href: "/admin/pb101/reports",
        label: "Reports",
        icon: "trend",
      },
    ],
  },
  {
    id: "players",
    label: "Player Management",
    icon: "users",
    links: [
      {
        href: "/admin/player-directory",
        label: "Player Directory",
        icon: "clipboard",
      },
    ],
  },
  {
    id: "club-rating",
    label: "Club Rating",
    icon: "chart",
    links: [
      {
        href: "/admin/club-rating/players",
        label: "Player Ratings",
        icon: "star",
      },
      {
        href: "/admin/club-rating/overdue",
        label: "Overdue Players",
        icon: "clock",
      },
      {
        href: "/admin/club-rating/restorations",
        label: "PodPlay Restorations",
        icon: "refresh",
      },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    icon: "settings",
    links: [
      {
        href: "/admin",
        label: "Admin Dashboard",
        icon: "settings",
      },
    ],
  },
];

