"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  ChevronRight,
  Clock3,
  LoaderCircle,
  LogOut,
  Package,
  Plus,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import AuthGuard from "./components/AuthGuard";

const API_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000";

// Update this URL if your FastAPI payment route uses another path.
const PAYMENT_INIT_URL = `${API_URL}/payments/initialize`;

type User = { id: number; username: string; email: string; created_at: string };

type Book = {
  id: number;
  title: string;
  author: string;
  price: number;
  cover_image: string | null;
};

type BooksResponse = { page: number; limit: number; total: number; results: Book[] };

type CartItem = {
  id?: number;
  book_id: number;
  quantity: number;
  book?: Book | null;
  title?: string;
  author?: string;
  price?: number;
  cover_image?: string | null;
};

type CartResponse = { items: CartItem[]; item_count: number; total: number };

type OrderResponse = {
  message: string;
  order_id: number;
  status: string;
  total_amount: number;
  created_at: string;
  items: { book_id: number; title: string; price: number; quantity: number; line_total: number }[];
};

type PaymentInitResponse = {
  authorization_url?: string;
  payment_url?: string;
  data?: { authorization_url?: string; payment_url?: string };
};

function getAuthHeaders(): HeadersInit {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem("access_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (typeof data?.message === "string") return data.message;
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((item: { msg?: string }) => item.msg)
        .filter(Boolean)
        .join(", ");
    }
  } catch {
    // The response wasn't JSON.
  }
  return `${fallback} (HTTP ${response.status})`;
}

function formatPrice(price: number): string {
  return new Intl.NumberFormat("en", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(price) ? price : 0);
}

function getItemBook(item: CartItem, books: Book[]): Book {
  if (item.book) return item.book;
  const match = books.find((b) => b.id === item.book_id);
  if (match) return match;
  return {
    id: item.book_id,
    title: item.title || `Book #${item.book_id}`,
    author: item.author || "Author unavailable",
    price: Number(item.price ?? 0),
    cover_image: item.cover_image ?? null,
  };
}

// Fetch + parse helper that throws a readable error.
async function fetchJson<T>(url: string, fallback: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(await getErrorMessage(response, fallback));
  return response.json();
}

const eyebrow = "text-xs font-medium tracking-wide text-[#8a7a55]";
const iconBtn =
  "relative inline-flex h-10 min-w-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-[#e3dccb] bg-[#fbf8f1] px-3 text-sm font-medium text-[#1f3d2f] transition hover:border-[#1f3d2f] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f3d2f]";
const btn =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1f3d2f] px-5 py-3 text-sm font-semibold text-[#f6f2e9] transition hover:bg-[#2b5240] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f3d2f]";

export default function Home() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [userError, setUserError] = useState("");

  const [books, setBooks] = useState<Book[]>([]);
  const [loadingBooks, setLoadingBooks] = useState(true);
  const [booksError, setBooksError] = useState("");
  const [search, setSearch] = useState("");

  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartTotal, setCartTotal] = useState(0);
  const [cartItemCount, setCartItemCount] = useState(0);
  const [loadingCart, setLoadingCart] = useState(true);
  const [cartError, setCartError] = useState("");
  const [cartOpen, setCartOpen] = useState(false);

  const [addingBookId, setAddingBookId] = useState<number | null>(null);
  const [removingBookId, setRemovingBookId] = useState<number | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [pendingOrderId, setPendingOrderId] = useState<number | null>(null);

  // Load the account and book collection.
  useEffect(() => {
    let cancelled = false;
    const headers = getAuthHeaders();

    (async () => {
      const [userResult, booksResult] = await Promise.allSettled([
        fetchJson<User>(`${API_URL}/me`, "Unable to load your account", { headers }),
        fetchJson<BooksResponse>(`${API_URL}/books`, "Unable to load books", {
          headers,
          cache: "no-store",
        }),
      ]);
      if (cancelled) return;

      if (userResult.status === "fulfilled") {
        setUser(userResult.value);
        setUserError("");
      } else {
        setUserError(userResult.reason?.message || "Unable to load your account.");
      }

      if (booksResult.status === "fulfilled") {
        const data = booksResult.value;
        setBooks(Array.isArray(data.results) ? data.results : []);
        setBooksError("");
      } else {
        setBooksError(booksResult.reason?.message || "Unable to load books.");
      }

      setLoadingUser(false);
      setLoadingBooks(false);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // GET /cart
  const loadCart = useCallback(async () => {
    setLoadingCart(true);
    setCartError("");
    try {
      const data = await fetchJson<CartResponse>(`${API_URL}/cart`, "Unable to load your cart", {
        method: "GET",
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const items = Array.isArray(data.items) ? data.items : [];
      setCart(items);
      setCartTotal(Number(data.total ?? 0));
      setCartItemCount(
        Number(data.item_count ?? items.reduce((s, i) => s + Number(i.quantity || 0), 0))
      );
    } catch (error) {
      setCartError(error instanceof Error ? error.message : "Unable to load your cart.");
    } finally {
      setLoadingCart(false);
    }
  }, []);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  // Escape closes the cart; lock page scroll while it is open.
  useEffect(() => {
    if (!cartOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setCartOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [cartOpen]);

  // POST /cart
  async function handleAddToCart(book: Book) {
    setAddingBookId(book.id);
    setCartError("");
    try {
      const response = await fetch(`${API_URL}/cart`, {
        method: "POST",
        headers: { ...getAuthHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ book_id: book.id, quantity: 1 }),
      });
      if (!response.ok) {
        throw new Error(await getErrorMessage(response, "Unable to add this book"));
      }
      await loadCart();
      setCartOpen(true);
    } catch (error) {
      setCartError(
        error instanceof Error ? error.message : "Unable to add this book to your cart."
      );
      setCartOpen(true);
    } finally {
      setAddingBookId(null);
    }
  }

  // DELETE /cart/{book_id}
  async function handleRemoveFromCart(bookId: number) {
    setRemovingBookId(bookId);
    setCartError("");
    try {
      const response = await fetch(`${API_URL}/cart/${bookId}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      if (!response.ok) {
        throw new Error(await getErrorMessage(response, "Unable to remove this book"));
      }
      await loadCart();
    } catch (error) {
      setCartError(
        error instanceof Error ? error.message : "Unable to remove this book from your cart."
      );
    } finally {
      setRemovingBookId(null);
    }
  }

  // POST /orders, then initialize Paystack payment.
  async function handleCheckout() {
    if (creatingOrder || loadingCart || cart.length === 0) return;

    setCreatingOrder(true);
    setCartError("");

    const headers: HeadersInit = { ...getAuthHeaders(), "Content-Type": "application/json" };

    try {
      let orderId = pendingOrderId;

      // Reuse an order if it was created but payment initialization failed.
      if (orderId === null) {
        const orderResponse = await fetch(`${API_URL}/orders`, {
          method: "POST",
          headers,
          cache: "no-store",
        });
        if (!orderResponse.ok) {
          throw new Error(await getErrorMessage(orderResponse, "Unable to create your order"));
        }
        const order: OrderResponse = await orderResponse.json();
        if (!Number.isInteger(Number(order.order_id)) || Number(order.order_id) <= 0) {
          throw new Error("The server did not return a valid order ID.");
        }
        orderId = Number(order.order_id);
        setPendingOrderId(orderId);
      }

      const paymentResponse = await fetch(PAYMENT_INIT_URL, {
        method: "POST",
        headers,
        body: JSON.stringify({ order_id: orderId }),
        cache: "no-store",
      });

      if (!paymentResponse.ok) {
        throw new Error(
          `Order #${orderId} was created, but payment could not be started. ` +
            (await getErrorMessage(paymentResponse, "Please try again."))
        );
      }

      const payment: PaymentInitResponse = await paymentResponse.json();
      const authorizationUrl =
        payment.authorization_url ??
        payment.payment_url ??
        payment.data?.authorization_url ??
        payment.data?.payment_url;

      if (!authorizationUrl) {
        throw new Error(
          `Order #${orderId} was created, but the payment response did not include a checkout URL.`
        );
      }

      let checkoutUrl: URL;
      try {
        checkoutUrl = new URL(authorizationUrl);
      } catch {
        throw new Error("The server returned an invalid payment URL.");
      }

      if (
        checkoutUrl.protocol !== "https:" ||
        !(checkoutUrl.hostname === "paystack.com" || checkoutUrl.hostname.endsWith(".paystack.com"))
      ) {
        throw new Error("The server returned an unexpected payment URL. Please contact support.");
      }

      window.location.assign(checkoutUrl.toString());
    } catch (error) {
      setCartError(error instanceof Error ? error.message : "Checkout failed. Please try again.");
      setCreatingOrder(false);
    }
  }

  // POST /logout
  async function handleLogout() {
    setLoggingOut(true);
    setLogoutError("");
    try {
      const response = await fetch(`${API_URL}/logout`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      if (!response.ok) throw new Error(await getErrorMessage(response, "Logout failed"));
      localStorage.removeItem("access_token");
      router.replace("/auth/login");
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : "Unable to log out. Please try again.");
      setLoggingOut(false);
    }
  }

  const query = search.trim().toLowerCase();
  const filteredBooks = books.filter((b) => `${b.title} ${b.author}`.toLowerCase().includes(query));
  const heroCovers = books.filter((b) => b.cover_image).slice(0, 3);

  const joinedDate = user?.created_at
    ? new Date(user.created_at).toLocaleDateString("en", { month: "long", year: "numeric" })
    : "";

  const scrollToBooks = () => {
    setCartOpen(false);
    document.getElementById("books")?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <AuthGuard>
      <main className="min-h-dvh bg-[#f6f2e9] text-[#16231c] antialiased">
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-[#e3dccb] bg-[#f6f2e9]/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-8 lg:px-12">
            <a href="/" className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#1f3d2f] font-serif text-base text-[#f6f2e9]">
                R
              </span>
              <span className="font-serif text-xl tracking-tight sm:text-2xl">Readab</span>
            </a>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => router.push("/orders")}
                aria-label="My orders"
                className={iconBtn}
              >
                <Package className="h-4 w-4" />
                <span className="hidden sm:inline">Orders</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setCartOpen(true);
                  void loadCart();
                }}
                aria-label={`Open cart, ${cartItemCount} items`}
                className={iconBtn}
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="hidden sm:inline">Cart</span>
                {cartItemCount > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#b08d4f] px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-[#f6f2e9]">
                    {cartItemCount}
                  </span>
                )}
              </button>

              {!loadingUser && user && (
                <span
                  title={user.username}
                  aria-label={user.username}
                  className="hidden h-10 w-10 place-items-center rounded-full bg-[#1f3d2f] text-sm font-semibold text-[#f6f2e9] sm:grid"
                >
                  {user.username.charAt(0).toUpperCase()}
                </span>
              )}

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Log out"
                className={iconBtn}
              >
                {loggingOut ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                <span className="hidden md:inline">{loggingOut ? "Logging out..." : "Log out"}</span>
              </button>
            </div>
          </div>
        </header>

        {logoutError && (
          <div
            role="alert"
            className="mx-4 mt-4 max-w-7xl rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-8 lg:mx-auto lg:px-5"
          >
            {logoutError}
          </div>
        )}

        <div className="mx-auto max-w-7xl px-4 pb-28 pt-5 sm:px-8 sm:pb-20 sm:pt-10 lg:px-12">
          {/* Hero */}
          <section className="relative overflow-hidden rounded-[28px] bg-[#1f3d2f] text-[#f6f2e9] sm:rounded-[36px]">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#b08d4f]/20 blur-3xl"
            />
            <div className="relative grid items-center gap-10 px-6 pb-8 pt-10 sm:px-12 sm:pt-14 lg:grid-cols-[1.2fr_1fr] lg:px-16 lg:pt-20">
              <div>
                <p className="mb-4 text-sm text-[#d9c08a] sm:mb-6">A space for your next chapter</p>

                {loadingUser ? (
                  <div className="h-24 w-full max-w-sm animate-pulse rounded-xl bg-white/10" />
                ) : user ? (
                  <h1 className="max-w-2xl font-serif text-[2.6rem] leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
                    Welcome back, <span className="text-[#d9c08a]">{user.username}</span>.
                  </h1>
                ) : (
                  <h1 className="max-w-2xl font-serif text-[2.6rem] leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
                    Your next chapter starts here.
                  </h1>
                )}

                <p className="mt-5 max-w-md text-[15px] leading-7 text-[#c9d4c8] sm:mt-6 sm:text-base">
                  Good books make room for new ideas. Find something worth spending time with.
                </p>

                <button
                  type="button"
                  onClick={scrollToBooks}
                  className="mt-7 inline-flex cursor-pointer items-center gap-2.5 rounded-full bg-[#f6f2e9] px-6 py-3.5 text-sm font-semibold text-[#1f3d2f] transition hover:bg-white active:scale-[0.98] sm:mt-9"
                >
                  Browse the collection
                  <ArrowDownRight className="h-4 w-4" />
                </button>
              </div>

              {/* Fanned covers from the real catalogue */}
              {heroCovers.length > 0 && (
                <div className="relative mx-auto hidden h-72 w-full max-w-xs lg:block" aria-hidden>
                  {heroCovers.map((book, i) => (
                    <img
                      key={book.id}
                      src={book.cover_image as string}
                      alt=""
                      className="absolute top-1/2 h-60 w-40 -translate-y-1/2 rounded-md object-cover shadow-2xl shadow-black/40 ring-1 ring-white/10"
                      style={{
                        left: `${i * 28}%`,
                        transform: `translateY(-50%) rotate(${(i - 1) * 7}deg)`,
                        zIndex: i,
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Account strip */}
            <dl className="relative mx-3 mb-3 grid grid-cols-1 gap-px overflow-hidden rounded-2xl bg-white/10 sm:mx-5 sm:mb-5 sm:grid-cols-2">
              <div className="bg-[#1f3d2f]/90 px-5 py-4 sm:px-7">
                <dt className="flex items-center gap-2 text-xs text-[#9fb2a2]">
                  <UserRound className="h-3.5 w-3.5" /> Account
                </dt>
                <dd className="mt-1 truncate text-sm">
                  {loadingUser ? (
                    <span className="inline-block h-4 w-40 animate-pulse rounded bg-white/10" />
                  ) : user ? (
                    user.email
                  ) : (
                    <span className="text-red-300">{userError || "Account details unavailable."}</span>
                  )}
                </dd>
              </div>
              <div className="bg-[#1f3d2f]/90 px-5 py-4 sm:px-7">
                <dt className="flex items-center gap-2 text-xs text-[#9fb2a2]">
                  <Clock3 className="h-3.5 w-3.5" /> Member since
                </dt>
                <dd className="mt-1 text-sm">
                  {loadingUser ? (
                    <span className="inline-block h-4 w-28 animate-pulse rounded bg-white/10" />
                  ) : user ? (
                    joinedDate
                  ) : (
                    "Not available"
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* Collection */}
          <section id="books" className="scroll-mt-20 pt-14 sm:pt-20">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className={eyebrow}>Curated for curious minds</p>
                <h2 className="mt-2 font-serif text-4xl tracking-tight sm:text-5xl">The collection</h2>
              </div>

              <label className="flex w-full items-center gap-3 rounded-full border border-[#e3dccb] bg-[#fbf8f1] px-4 py-3 transition focus-within:border-[#1f3d2f] sm:max-w-xs">
                <Search className="h-4 w-4 shrink-0 text-[#6f7569]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search titles or authors"
                  aria-label="Search books"
                  className="w-full bg-transparent text-base outline-none placeholder:text-[#9a9b8e] sm:text-sm"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded-full bg-[#e3dccb] text-[#1f3d2f]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </label>
            </div>

            <p className="mb-6 mt-6 border-t border-[#e3dccb] pt-4 text-sm text-[#6f7569] sm:mb-8">
              {loadingBooks
                ? "Finding your books..."
                : `${filteredBooks.length} ${filteredBooks.length === 1 ? "book" : "books"}`}
            </p>

            {booksError && (
              <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
                <p>{booksError}</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 cursor-pointer font-semibold underline underline-offset-4"
                >
                  Try again
                </button>
              </div>
            )}

            {loadingBooks ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n}>
                    <div className="aspect-[2/3] animate-pulse rounded-md bg-[#ebe5d5]" />
                    <div className="mt-4 h-4 w-3/4 animate-pulse rounded bg-[#ebe5d5]" />
                  </div>
                ))}
              </div>
            ) : !booksError && filteredBooks.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#d9d1bc] px-6 py-16 text-center sm:py-20">
                <BookOpen className="mx-auto h-8 w-8 text-[#8a7a55]" />
                <p className="mt-4 font-serif text-2xl sm:text-3xl">
                  {books.length === 0 ? "Your shelves are waiting." : "No matches found."}
                </p>
                <p className="mt-2 text-sm text-[#6f7569]">
                  {books.length === 0
                    ? "Books added to the library will appear here."
                    : "Try another book title or author."}
                </p>
              </div>
            ) : (
              !booksError && (
                <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-14 lg:grid-cols-4 lg:gap-x-8">
                  {filteredBooks.map((book) => {
                    const inCart = cart.some((i) => i.book_id === book.id);
                    const adding = addingBookId === book.id;

                    return (
                      <article key={book.id} className="group flex flex-col">
                        <div className="relative aspect-[2/3] overflow-hidden rounded-r-lg rounded-l-sm bg-[#ebe5d5] shadow-[0_24px_30px_-18px_rgba(22,35,28,0.6)] ring-1 ring-black/5 transition duration-300 sm:group-hover:-translate-y-1.5">
                          {book.cover_image ? (
                            <img
                              src={book.cover_image}
                              alt={`Cover of ${book.title}`}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="grid h-full place-items-center bg-gradient-to-br from-[#e6dfca] to-[#d5cdb4] p-5 text-center">
                              <span className="font-serif text-lg leading-snug text-[#33503c] sm:text-xl">
                                {book.title}
                              </span>
                            </div>
                          )}
                          {/* spine highlight */}
                          <span
                            aria-hidden
                            className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/25 via-white/10 to-transparent"
                          />
                          {inCart && (
                            <span className="absolute right-2 top-2 rounded-full bg-[#1f3d2f] px-2.5 py-1 text-[10px] font-semibold text-[#f6f2e9] shadow">
                              In cart
                            </span>
                          )}
                        </div>

                        <div className="mt-4 flex-1">
                          <h3 className="line-clamp-2 font-serif text-lg leading-snug tracking-tight sm:text-xl">
                            {book.title}
                          </h3>
                          <p className="mt-1 line-clamp-1 text-[13px] text-[#6f7569] sm:text-sm">
                            {book.author}
                          </p>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-base font-semibold tabular-nums text-[#1f3d2f]">
                            {formatPrice(book.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddToCart(book)}
                            disabled={adding}
                            aria-label={`Add ${book.title} to cart`}
                            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#1f3d2f] px-3.5 text-xs font-semibold text-[#1f3d2f] transition hover:bg-[#1f3d2f] hover:text-[#f6f2e9] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {adding ? (
                              <LoaderCircle className="h-4 w-4 animate-spin" />
                            ) : (
                              <Plus className="h-4 w-4" />
                            )}
                            <span className="hidden min-[400px]:inline">{adding ? "Adding" : "Add"}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            )}
          </section>

          <footer className="mt-20 flex flex-col justify-between gap-2 border-t border-[#e3dccb] pt-6 text-xs text-[#6f7569] sm:mt-24 sm:flex-row">
            <p className="font-serif text-base text-[#16231c]">Readab</p>
            <p>A little time with a book goes a long way.</p>
          </footer>
        </div>

        {/* Mobile cart bar */}
        {cartItemCount > 0 && !cartOpen && (
          <div className="fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:hidden">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="flex w-full cursor-pointer items-center justify-between rounded-full bg-[#1f3d2f] px-5 py-3.5 text-[#f6f2e9] shadow-xl shadow-black/25 active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5 text-sm font-semibold">
                <ShoppingBag className="h-4 w-4" />
                View cart ({cartItemCount})
              </span>
              <span className="font-serif text-lg tabular-nums">{formatPrice(cartTotal)}</span>
            </button>
          </div>
        )}

        {/* Cart backdrop */}
        <button
          type="button"
          aria-label="Close shopping cart"
          tabIndex={cartOpen ? 0 : -1}
          onClick={() => setCartOpen(false)}
          className={`fixed inset-0 z-40 cursor-default bg-[#0f1c15]/55 backdrop-blur-sm transition-opacity duration-300 ${
            cartOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
        />

        {/* Cart: bottom sheet on mobile, side drawer on larger screens */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Shopping cart"
          aria-hidden={!cartOpen}
          className={`fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-[#f6f2e9] shadow-2xl shadow-black/30 transition-transform duration-300 ease-in-out sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-full sm:max-w-md sm:rounded-none ${
            cartOpen ? "translate-y-0 sm:translate-x-0" : "translate-y-full sm:translate-x-full sm:translate-y-0"
          }`}
        >
          <div className="mx-auto mt-3 h-1 w-10 rounded-full bg-[#d9d1bc] sm:hidden" aria-hidden />

          <div className="flex items-start justify-between border-b border-[#e3dccb] px-5 pb-4 pt-4 sm:px-8 sm:py-6">
            <div>
              <h2 className="font-serif text-2xl sm:text-3xl">Shopping cart</h2>
              <p className="mt-1 text-xs text-[#6f7569]">
                {cartItemCount} {cartItemCount === 1 ? "item" : "items"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCartOpen(false)}
              aria-label="Close cart"
              className="grid h-10 w-10 cursor-pointer place-items-center rounded-full border border-[#e3dccb] text-[#1f3d2f] transition hover:border-[#1f3d2f]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {cartError && (
            <div
              role="alert"
              className="mx-5 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-8"
            >
              <p>{cartError}</p>
              <div className="mt-2 flex flex-wrap gap-x-4">
                <button
                  type="button"
                  onClick={() => void loadCart()}
                  className="cursor-pointer font-semibold underline underline-offset-4"
                >
                  Retry loading cart
                </button>
                {pendingOrderId !== null && (
                  <button
                    type="button"
                    onClick={() => router.push("/orders")}
                    className="cursor-pointer font-semibold underline underline-offset-4"
                  >
                    View order #{pendingOrderId}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-8 sm:py-6">
            {loadingCart && cart.length === 0 ? (
              <div className="space-y-4">
                {[1, 2].map((n) => (
                  <div key={n} className="h-28 animate-pulse rounded-xl bg-[#ebe5d5]" />
                ))}
              </div>
            ) : cart.length === 0 ? (
              <div className="flex min-h-64 flex-col items-center justify-center text-center">
                <ShoppingBag className="h-9 w-9 text-[#8a7a55]" strokeWidth={1.4} />
                <h3 className="mt-5 font-serif text-2xl sm:text-3xl">Your cart is empty</h3>
                <p className="mt-2 max-w-xs text-sm leading-6 text-[#6f7569]">
                  Find a book that catches your eye and add it to your collection.
                </p>
                <button type="button" onClick={scrollToBooks} className={`${btn} mt-6`}>
                  Browse books
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#e3dccb]">
                {cart.map((item, index) => {
                  const book = getItemBook(item, books);
                  const lineTotal = Number(book.price || 0) * Number(item.quantity || 1);

                  return (
                    <article key={`${item.book_id}-${item.id ?? index}`} className="flex gap-4 py-5 first:pt-0">
                      {book.cover_image ? (
                        <img
                          src={book.cover_image}
                          alt={`Cover of ${book.title}`}
                          className="h-28 w-[76px] shrink-0 rounded-r-md rounded-l-sm object-cover shadow-md shadow-black/20"
                        />
                      ) : (
                        <div className="grid h-28 w-[76px] shrink-0 place-items-center rounded-sm bg-[#ebe5d5] p-2 text-center">
                          <span className="font-serif text-xs leading-4 text-[#45604a]">{book.title}</span>
                        </div>
                      )}

                      <div className="flex min-w-0 flex-1 flex-col">
                        <h3 className="line-clamp-2 font-serif text-lg leading-snug">{book.title}</h3>
                        <p className="mt-0.5 line-clamp-1 text-xs text-[#6f7569]">
                          {book.author} · Qty {item.quantity}
                        </p>
                        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
                          <span className="text-sm font-semibold tabular-nums text-[#1f3d2f]">
                            {formatPrice(lineTotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveFromCart(item.book_id)}
                            disabled={removingBookId === item.book_id}
                            className="cursor-pointer py-1 text-xs font-medium text-[#9a6259] underline underline-offset-4 transition hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {removingBookId === item.book_id ? (
                              <span className="inline-flex items-center gap-1">
                                <LoaderCircle className="h-3 w-3 animate-spin" />
                                Removing...
                              </span>
                            ) : (
                              "Remove"
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div className="border-t border-[#e3dccb] bg-[#fbf8f1] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 sm:px-8 sm:py-6">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-[#6f7569]">Subtotal</span>
              <span className="font-serif text-3xl tabular-nums text-[#1f3d2f]">{formatPrice(cartTotal)}</span>
            </div>
            <p className="mt-1.5 text-xs leading-5 text-[#6f7569]">
              Your final order total is calculated and validated by the server.
            </p>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={cart.length === 0 || loadingCart || creatingOrder}
              className={`${btn} mt-4 w-full py-4`}
            >
              {creatingOrder ? (
                <>
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  Preparing your order...
                </>
              ) : (
                <>
                  Continue to payment
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="cursor-pointer rounded-full border border-[#e3dccb] px-4 py-3 text-sm font-medium text-[#1f3d2f] transition hover:border-[#1f3d2f]"
              >
                Keep browsing
              </button>
              <button
                type="button"
                onClick={() => router.push("/orders")}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[#e3dccb] px-4 py-3 text-sm font-medium text-[#1f3d2f] transition hover:border-[#1f3d2f]"
              >
                Order history
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </aside>
      </main>
    </AuthGuard>
  );
}