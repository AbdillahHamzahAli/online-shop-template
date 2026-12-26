type UserMenuProps = { name: string; email: string };

export function UserMenu({ email }: UserMenuProps) {
  return (
    <p className="truncate px-2 py-1.5 text-sm" title={email}>
      {email}
    </p>
  );
}
