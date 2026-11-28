
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Clock3,
  LoaderCircle,
  LogOut,
  Package,
  Search,
  ShoppingBag,
  UserRound,
  X,
} from "lucide-react";
import AuthGuard from "./components/AuthGuard";

const API_URL =
  process.env.NEXT_PUBLIC_BACKEND_URL || "http://127.0.0.1:8000";

// Update this URL if your FastAPI payment route uses another path.
const PAYMENT_INIT_URL = `${API_URL}/payments/initialize`;

type User = {
  id: number;
  username: string;
  email: string;
  created_at: string;
};

type Book = {
  id: number;
  title: string;
  author: string;
  price: number;
  cover_image: string | null;
};

type BooksResponse = {
  page: number;
  limit: number;
  total: number;
  results: Book[];
};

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

type CartResponse = {
  items: CartItem[];
  item_count: number;
  total: number;
};

type OrderResponse = {
  message: string;
  order_id: number;
  status: string;
  total_amount: number;
  created_at: string;
  items: {
    book_id: number;
    title: string;
    price: number;
    quantity: number;
    line_total: number;
  }[];
};

type PaymentInitResponse = {
  authorization_url?: string;
  payment_url?: string;
  data?: {
    authorization_url?: string;
    payment_url?: string;
  };
};

function getAuthHeaders(): HeadersInit {
  if (typeof window === "undefined") return {};

  const token = localStorage.getItem("access_token");

  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function getErrorMessage(
  response: Response,
  fallback: string
): Promise<string> {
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

  const matchingBook = books.find((book) => book.id === item.book_id);
  if (matchingBook) return matchingBook;

  return {
    id: item.book_id,
    title: item.title || `Book #${item.book_id}`,
    author: item.author || "Author unavailable",
    price: Number(item.price ?? 0),
    cover_image: item.cover_image ?? null,
  };
}

const eyebrow =
  "text-[11px] font-medium uppercase tracking-[0.24em] text-[#8a7a55]";
const pill =
  "inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#e3dccb] bg-[#fbf8f1] px-3.5 text-sm font-medium text-[#1f3d2f] transition hover:border-[#1f3d2f] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";
const btn =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1f3d2f] px-5 py-3 text-sm font-semibold text-[#f6f2e9] transition hover:bg-[#2b5240] disabled:cursor-not-allowed disabled:opacity-50";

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

    async function fetchInitialData() {
      const headers = getAuthHeaders();

      const [userResult, booksResult] = await Promise.allSettled([
        fetch(`${API_URL}/me`, { headers }),
        fetch(`${API_URL}/books`, {
          headers,
          cache: "no-store",
        }),
      ]);

      if (cancelled) return;

      if (userResult.status === "fulfilled") {
        try {
          if (!userResult.value.ok) {
            throw new Error(
              await getErrorMessage(
                userResult.value,
                "Unable to load your account"
              )
            );
          }

          const data: User = await userResult.value.json();

          if (!cancelled) {
            setUser(data);
            setUserError("");
          }
        } catch (error) {
          if (!cancelled) {
            setUserError(
              error instanceof Error
                ? error.message
                : "Unable to load your account."
            );
          }
        }
      } else {
        setUserError("Unable to connect to your account.");
      }

      if (booksResult.status === "fulfilled") {
        try {
          if (!booksResult.value.ok) {
            throw new Error(
              await getErrorMessage(
                booksResult.value,
                "Unable to load books"
              )
            );
          }

          const data: BooksResponse = await booksResult.value.json();

          if (!cancelled) {
            setBooks(Array.isArray(data.results) ? data.results : []);
            setBooksError("");
          }
        } catch (error) {
          if (!cancelled) {
            setBooksError(
              error instanceof Error
                ? error.message
                : "Unable to load books."
            );
          }
        }
      } else {
        setBooksError("Unable to connect to the books service.");
      }

      if (!cancelled) {
        setLoadingUser(false);
        setLoadingBooks(false);
      }
    }

    void fetchInitialData();

    return () => {
      cancelled = true;
    };
  }, []);

  // GET /cart
  const loadCart = useCallback(async () => {
    setLoadingCart(true);
    setCartError("");

    try {
      const response = await fetch(`${API_URL}/cart`, {
        method: "GET",
        headers: getAuthHeaders(),
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(response, "Unable to load your cart")
        );
      }

      const data: CartResponse = await response.json();
      const items = Array.isArray(data.items) ? data.items : [];

      setCart(items);
      setCartTotal(Number(data.total ?? 0));
      setCartItemCount(
        Number(
          data.item_count ??
          items.reduce(
            (sum, item) => sum + Number(item.quantity || 0),
            0
          )
        )
      );
    } catch (error) {
      setCartError(
        error instanceof Error ? error.message : "Unable to load your cart."
      );
    } finally {
      setLoadingCart(false);
    }
  }, []);

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  // Escape closes the cart drawer.
  useEffect(() => {
    if (!cartOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setCartOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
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
        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          book_id: book.id,
          quantity: 1,
        }),
      });

      if (!response.ok) {
        throw new Error(
          await getErrorMessage(response, "Unable to add this book")
        );
      }

      await loadCart();
      setCartOpen(true);
    } catch (error) {
      setCartError(
        error instanceof Error
          ? error.message
          : "Unable to add this book to your cart."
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
        throw new Error(
          await getErrorMessage(response, "Unable to remove this book")
        );
      }

      await loadCart();
    } catch (error) {
      setCartError(
        error instanceof Error
          ? error.message
          : "Unable to remove this book from your cart."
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

    const headers: HeadersInit = {
      ...getAuthHeaders(),
      "Content-Type": "application/json",
    };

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
          throw new Error(
            await getErrorMessage(orderResponse, "Unable to create your order")
          );
        }

        const order: OrderResponse = await orderResponse.json();

        if (
          !Number.isInteger(Number(order.order_id)) ||
          Number(order.order_id) <= 0
        ) {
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
          (await getErrorMessage(
            paymentResponse,
            "Please try again."
          ))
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
        !(
          checkoutUrl.hostname === "paystack.com" ||
          checkoutUrl.hostname.endsWith(".paystack.com")
        )
      ) {
        throw new Error(
          "The server returned an unexpected payment URL. Please contact support."
        );
      }

      window.location.assign(checkoutUrl.toString());
    } catch (error) {
      setCartError(
        error instanceof Error
          ? error.message
          : "Checkout failed. Please try again."
      );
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

      if (!response.ok) {
        throw new Error(await getErrorMessage(response, "Logout failed"));
      }

      localStorage.removeItem("access_token");
      router.replace("/auth/login");
    } catch (error) {
      setLogoutError(
        error instanceof Error
          ? error.message
          : "Unable to log out. Please try again."
      );
      setLoggingOut(false);
    }
  }

  const filteredBooks = books.filter((book) =>
    `${book.title} ${book.author}`
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );

  const joinedDate = user?.created_at
    ? new Date(user.created_at).toLocaleDateString("en", {
      month: "long",
      year: "numeric",
    })
    : "";

  return (
    <AuthGuard>
      <main className="min-h-screen bg-[#f6f2e9] text-[#16231c] antialiased">
        {/* Header */}
        <header className="sticky top-0 z-30 border-b border-[#e3dccb] bg-[#f6f2e9]/85 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
            <a href="/" className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center border border-[#1f3d2f] font-serif text-lg text-[#1f3d2f]">
                R
              </span>
              <span className="font-serif text-2xl tracking-tight">Readab</span>
            </a>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => router.push("/orders")}
                aria-label="My orders"
                className={pill}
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
                className={pill}
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="hidden sm:inline">Cart</span>
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#b08d4f] px-1.5 text-[10px] font-semibold tabular-nums text-white">
                  {cartItemCount}
                </span>
              </button>

              {!loadingUser && user && (
                <span
                  title={user.username}
                  aria-label={user.username}
                  className="grid h-10 w-10 place-items-center rounded-full bg-[#1f3d2f] text-sm font-semibold text-[#f6f2e9]"
                >
                  {user.username.charAt(0).toUpperCase()}
                </span>
              )}

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Log out"
                className={pill}
              >
                {loggingOut ? (
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                ) : (
                  <LogOut className="h-4 w-4" />
                )}
                <span className="hidden md:inline">
                  {loggingOut ? "Logging out..." : "Log out"}
                </span>
              </button>
            </div>
          </div>
        </header>

        {logoutError && (
          <div
            role="alert"
            className="mx-auto mt-4 max-w-7xl rounded-lg border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700"
          >
            {logoutError}
          </div>
        )}

        <div className="mx-auto max-w-7xl px-5 pb-20 pt-8 sm:px-8 sm:pt-12 lg:px-12">
          {/* Hero */}
          <section className="overflow-hidden rounded-3xl bg-[#1f3d2f] text-[#f6f2e9]">
            <div className="px-7 py-12 sm:px-12 sm:py-16 lg:px-16 lg:py-20">
              <p className="mb-6 text-[11px] font-medium uppercase tracking-[0.28em] text-[#d9c08a]">
                A space for your next chapter
              </p>

              {loadingUser ? (
                <div className="h-14 w-72 animate-pulse rounded bg-white/10" />
              ) : user ? (
                <h1 className="max-w-3xl font-serif text-5xl leading-[1.02] tracking-tight sm:text-7xl">
                  Welcome back,{" "}
                  <span className="italic text-[#d9c08a]">{user.username}</span>.
                </h1>
              ) : (
                <h1 className="max-w-3xl font-serif text-5xl leading-[1.02] tracking-tight sm:text-7xl">
                  Your next chapter starts here.
                </h1>
              )}

              <p className="mt-6 max-w-md text-base leading-7 text-[#c9d4c8]">
                Good books make room for new ideas. Find something worth
                spending time with.
              </p>

              <a
                href="#books"
                className="mt-9 inline-flex items-center gap-3 rounded-full bg-[#f6f2e9] px-6 py-3.5 text-sm font-semibold text-[#1f3d2f] transition hover:bg-white"
              >
                Explore the collection
                <ArrowDownRight className="h-4 w-4" />
              </a>
            </div>

            {/* Account strip */}
            <dl className="grid divide-y divide-white/10 border-t border-white/10 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="px-7 py-5 sm:px-12 lg:px-16">
                <dt className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#9fb2a2]">
                  <UserRound className="h-3.5 w-3.5" /> Account
                </dt>
                <dd className="mt-1.5 truncate text-sm">
                  {loadingUser ? (
                    <span className="inline-block h-4 w-40 animate-pulse rounded bg-white/10" />
                  ) : user ? (
                    user.email
                  ) : (
                    <span className="text-red-300">
                      {userError || "Account details unavailable."}
                    </span>
                  )}
                </dd>
              </div>
              <div className="px-7 py-5 sm:px-12">
                <dt className="flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-[#9fb2a2]">
                  <Clock3 className="h-3.5 w-3.5" /> Member since
                </dt>
                <dd className="mt-1.5 text-sm">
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
          <section id="books" className="scroll-mt-24 pt-20">
            <div className="mb-10 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
              <div>
                <p className={eyebrow}>Curated for curious minds</p>
                <h2 className="mt-3 font-serif text-5xl tracking-tight">
                  The collection
                </h2>
              </div>

              <label className="flex w-full items-center gap-3 border-b border-[#16231c]/25 py-2.5 transition focus-within:border-[#1f3d2f] sm:max-w-xs">
                <Search className="h-4 w-4 shrink-0 text-[#6f7569]" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search titles or authors"
                  aria-label="Search books"
                  className="w-full bg-transparent text-sm outline-none placeholder:text-[#9a9b8e]"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="cursor-pointer text-xs text-[#6f7569] hover:text-[#1f3d2f]"
                  >
                    Clear
                  </button>
                )}
              </label>
            </div>

            <p className="mb-8 border-t border-[#e3dccb] pt-4 text-sm text-[#6f7569]">
              {loadingBooks
                ? "Finding your books..."
                : `${filteredBooks.length} ${filteredBooks.length === 1 ? "book" : "books"}`}
            </p>

            {booksError && (
              <div
                role="alert"
                className="mb-6 rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-700"
              >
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
              <div className="grid grid-cols-2 gap-x-6 gap-y-12 sm:grid-cols-3 lg:grid-cols-4">
                {[1, 2, 3, 4].map((item) => (
                  <div key={item}>
                    <div className="aspect-[2/3] animate-pulse rounded-sm bg-[#ebe5d5]" />
                    <div className="mt-4 h-4 w-3/4 animate-pulse rounded bg-[#ebe5d5]" />
                  </div>
                ))}
              </div>
            ) : !booksError && filteredBooks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#d9d1bc] px-6 py-20 text-center">
                <BookOpen className="mx-auto h-8 w-8 text-[#8a7a55]" />
                <p className="mt-4 font-serif text-3xl">
                  {books.length === 0
                    ? "Your shelves are waiting."
                    : "No matches found."}
                </p>
                <p className="mt-2 text-sm text-[#6f7569]">
                  {books.length === 0
                    ? "Books added to the library will appear here."
                    : "Try another book title or author."}
                </p>
              </div>
            ) : (
              !booksError && (
                <div className="grid grid-cols-2 gap-x-6 gap-y-14 sm:grid-cols-3 lg:grid-cols-4">
                  {filteredBooks.map((book) => {
                    const alreadyInCart = cart.some(
                      (item) => item.book_id === book.id
                    );

                    return (
                      <article key={book.id} className="group flex flex-col">
                        <div className="relative aspect-[2/3] overflow-hidden rounded-sm bg-[#ebe5d5] shadow-[0_18px_30px_-18px_rgba(22,35,28,0.55)] ring-1 ring-black/5 transition duration-300 group-hover:-translate-y-1.5">
                          {book.cover_image ? (
                            <img
                              src={book.cover_image}
                              alt={`Cover of ${book.title}`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="grid h-full place-items-center p-6 text-center">
                              <span className="font-serif text-xl leading-snug text-[#45604a]">
                                {book.title}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="mt-5 flex-1">
                          <h3 className="line-clamp-2 font-serif text-xl leading-snug tracking-tight">
                            {book.title}
                          </h3>
                          <p className="mt-1 text-sm text-[#6f7569]">
                            {book.author}
                          </p>
                        </div>

                        <div className="mt-4 flex items-center justify-between gap-2">
                          <span className="text-base font-semibold tabular-nums text-[#1f3d2f]">
                            {formatPrice(book.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAddToCart(book)}
                            disabled={addingBookId === book.id}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#1f3d2f] px-4 py-2 text-xs font-semibold text-[#1f3d2f] transition hover:bg-[#1f3d2f] hover:text-[#f6f2e9] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {addingBookId === book.id ? (
                              <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <ShoppingBag className="h-3.5 w-3.5" />
                            )}
                            {addingBookId === book.id
                              ? "Adding..."
                              : alreadyInCart
                                ? "Add another"
                                : "Add to cart"}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )
            )}
          </section>

          <footer className="mt-24 flex flex-col justify-between gap-3 border-t border-[#e3dccb] pt-6 text-xs text-[#6f7569] sm:flex-row">
            <p className="font-serif text-base text-[#16231c]">Readab</p>
            <p>A little time with a book goes a long way.</p>
          </footer>
        </div>

        {/* Cart backdrop */}
        <button
          type="button"
          aria-label="Close shopping cart"
          tabIndex={cartOpen ? 0 : -1}
          onClick={() => setCartOpen(false)}
          className={`fixed inset-0 z-40 cursor-default bg-[#0f1c15]/50 backdrop-blur-sm transition-opacity duration-300 ${
            cartOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
        />

        {/* Cart drawer */}
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Shopping cart"
          aria-hidden={!cartOpen}
          className={`fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col bg-[#f6f2e9] shadow-2xl shadow-black/20 transition-transform duration-300 ease-in-out ${
            cartOpen ? "translate-x-0" : "translate-x-full"
          }`}
        >
          <div className="flex items-start justify-between border-b border-[#e3dccb] px-6 py-6 sm:px-8">
            <div>
              <p className={eyebrow}>Your selection</p>
              <h2 className="mt-2 font-serif text-3xl">Shopping cart</h2>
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
              className="mx-6 mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:mx-8"
            >
              <p>{cartError}</p>
              <button
                type="button"
                onClick={() => void loadCart()}
                className="mt-2 cursor-pointer font-semibold underline underline-offset-4"
              >
                Retry loading cart
              </button>
              {pendingOrderId !== null && (
                <button
                  type="button"
                  onClick={() => router.push("/orders")}
                  className="ml-4 mt-2 cursor-pointer font-semibold underline underline-offset-4"
                >
                  View order #{pendingOrderId}
                </button>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
            {loadingCart && cart.length === 0 ? (
              <div className="space-y-4">
                {[1, 2].map((item) => (
                  <div key={item} className="h-28 animate-pulse rounded-lg bg-[#ebe5d5]" />
                ))}
              </div>
            ) : cart.length === 0 ? (
              <div className="flex h-full min-h-72 flex-col items-center justify-center text-center">
                <ShoppingBag className="h-9 w-9 text-[#8a7a55]" strokeWidth={1.4} />
                <h3 className="mt-5 font-serif text-3xl">Your cart is empty</h3>
                <p className="mt-2 max-w-xs text-sm leading-6 text-[#6f7569]">
                  Find a book that catches your eye and add it to your collection.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCartOpen(false);
                    document.getElementById("books")?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className={`${btn} mt-7`}
                >
                  Explore books
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#e3dccb]">
                {cart.map((item, index) => {
                  const book = getItemBook(item, books);
                  const lineTotal = Number(book.price || 0) * Number(item.quantity || 1);

                  return (
                    <article
                      key={`${item.book_id}-${item.id ?? index}`}
                      className="flex gap-4 py-5 first:pt-0"
                    >
                      {book.cover_image ? (
                        <img
                          src={book.cover_image}
                          alt={`Cover of ${book.title}`}
                          className="h-28 w-[76px] shrink-0 rounded-sm object-cover shadow-md shadow-black/15"
                        />
                      ) : (
                        <div className="grid h-28 w-[76px] shrink-0 place-items-center rounded-sm bg-[#ebe5d5] p-2 text-center">
                          <span className="font-serif text-xs leading-4 text-[#45604a]">
                            {book.title}
                          </span>
                        </div>
                      )}

                      <div className="flex min-w-0 flex-1 flex-col">
                        <h3 className="line-clamp-2 font-serif text-lg leading-snug">
                          {book.title}
                        </h3>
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
                            className="cursor-pointer text-xs font-medium text-[#9a6259] underline underline-offset-4 transition hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50"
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

          <div className="border-t border-[#e3dccb] bg-[#fbf8f1] px-6 py-6 sm:px-8">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-[#6f7569]">Subtotal</span>
              <span className="font-serif text-3xl tabular-nums text-[#1f3d2f]">
                {formatPrice(cartTotal)}
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-[#6f7569]">
              Your final order total is calculated and validated by the server.
            </p>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={cart.length === 0 || loadingCart || creatingOrder}
              className={`${btn} mt-5 w-full py-4`}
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

            <button
              type="button"
              onClick={() => setCartOpen(false)}
              className="mt-3 w-full cursor-pointer rounded-full border border-[#e3dccb] px-5 py-3 text-sm font-medium text-[#1f3d2f] transition hover:border-[#1f3d2f]"
            >
              Continue browsing
            </button>

            <button
              type="button"
              onClick={() => router.push("/orders")}
              className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 px-5 py-2 text-xs font-medium text-[#6f7569] transition hover:text-[#1f3d2f]"
            >
              <Package className="h-4 w-4" />
              View order history
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </aside>
      </main>
    </AuthGuard>
  );
}