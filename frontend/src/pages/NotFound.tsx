import { Link } from 'react-router';

export function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-3 p-8 text-center">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="text-sm text-slate-600">That address does not exist.</p>
      <Link to="/" className="text-sm font-medium text-indigo-600 underline">
        Back to the dashboard
      </Link>
    </div>
  );
}
