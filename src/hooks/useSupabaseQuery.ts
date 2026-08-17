import { useEffect, useState } from 'react';

export function useSupabaseQuery<T>(
  fetcher: () => Promise<{ data: T | null; error: { message: string } | null }>
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = async () => {
    setLoading(true);
    setError(null);
    const { data: result, error: err } = await fetcher();
    if (err) {
      setError(err.message);
    } else {
      setData(result);
    }
    setLoading(false);
  };

  useEffect(() => {
    refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { data, loading, error, refetch };
}
