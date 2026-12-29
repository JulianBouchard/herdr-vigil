//! Work split over a few threads: this laptop also runs your sessions, so never all of its cores.
use std::sync::atomic::{AtomicUsize, Ordering};

static THREADS: AtomicUsize = AtomicUsize::new(5);

pub fn set_threads(n: usize) {
    THREADS.store(n.max(1), Ordering::Relaxed);
}

/// Runs `f(column index, column)` over a column-major buffer.
pub fn columns<T: Send>(data: &mut [T], rows: usize, f: impl Fn(usize, &mut [T]) + Sync) {
    let cols = data.len() / rows.max(1);
    if ALONE.get() {
        return data.chunks_mut(rows.max(1)).enumerate().for_each(|(i, col)| f(i, col)); // `each` has the other threads
    }
    let threads = THREADS.load(Ordering::Relaxed);
    let block = cols.div_ceil(threads * 4).max(1);
    let queue = std::sync::Mutex::new(data.chunks_mut(block * rows).enumerate());
    std::thread::scope(|s| {
        for _ in 0..threads {
            s.spawn(|| {
                loop {
                    let next = queue.lock().ok().and_then(|mut q| q.next());
                    let Some((b, part)) = next else { break };
                    for (i, col) in part.chunks_mut(rows).enumerate() {
                        f(b * block + i, col);
                    }
                }
            });
        }
    });
}

thread_local! { static ALONE: std::cell::Cell<bool> = const { std::cell::Cell::new(false) }; }

/// Runs `f` for every item, each whole item on one thread; the first failure is the result.
pub fn each<T: Sync>(items: &[T], f: impl Fn(&T) -> anyhow::Result<()> + Sync) -> anyhow::Result<()> {
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| {
        let work = || {
            ALONE.set(true);
            while let Some(item) = items.get(next.fetch_add(1, Ordering::Relaxed)) {
                f(item)?;
            }
            Ok(())
        };
        let all: Vec<_> = (0..THREADS.load(Ordering::Relaxed)).map(|_| s.spawn(work)).collect();
        all.into_iter().try_for_each(|t| t.join().unwrap_or_else(|_| anyhow::bail!("a thread stopped")))
    })
}
