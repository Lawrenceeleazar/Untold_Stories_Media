import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BookOpen, BriefcaseBusiness, CheckCircle2, ChevronRight,
  GraduationCap, HeartPulse, Menu, Newspaper, Search, Send, ShieldCheck,
  UserRound, X, ImagePlus, Clock3, LogOut, LayoutDashboard, ExternalLink
} from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

const CATEGORIES = ["Lifestyle", "Education", "Business", "Health", "Entertainment", "Technology", "Opinion", "Other"];
const CONTACT = {
  address: "P. M. B. 05, Ozoro – Kwale Road, Delta State",
  phone: "+234 904 548 6364",
  schoolEmail: "hello@sdu.edu.ng",
  mediaEmail: "desirevictor792@gmail.com",
  portal: "https://student.sduportal.ng/login"
};

function slugify(value) {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function App() {
  const [page, setPage] = useState("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [articles, setArticles] = useState([]);
  const [activeCategory, setActiveCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authForm, setAuthForm] = useState({ name: "", email: "", password: "" });
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [articleForm, setArticleForm] = useState({ title: "", excerpt: "", body: "", category: "Lifestyle" });
  const [imageFile, setImageFile] = useState(null);
  const [editingArticleId, setEditingArticleId] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [managedUsers, setManagedUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [editorCategories, setEditorCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);

      if (event === "PASSWORD_RECOVERY") {
        setPage("reset-password");
        setNotice("Choose a new password for your account.");
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) { setProfile(null); return; }
    loadProfile();
  }, [user]);

  useEffect(() => { loadPublicArticles(); }, []);

  useEffect(() => {
    if (user && profile && ["reporter", "editor", "admin", "super_admin"].includes(profile.role)) loadSubmissions();
  }, [user, profile]);

  useEffect(() => {
    if (user && profile?.role === "super_admin") {
      loadManagedUsers();
    }
  }, [user, profile]);

  useEffect(() => {
    if (user && profile?.role === "editor") {
      loadEditorCategories();
    } else if (!user) {
      setEditorCategories([]);
    }
  }, [user, profile]);

  async function loadProfile() {
    const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).single();
    if (!error) setProfile(data);
  }

  async function loadPublicArticles() {
    if (!isSupabaseConfigured) { setArticles([]); return; }
    const { data } = await supabase.from("articles")
      .select("id,title,slug,excerpt,body,category,image_url,created_at,author_id")
      .eq("status", "published").order("published_at", { ascending: false }).limit(30);
    setArticles(data || []);
  }

  async function loadSubmissions() {
    if (!isSupabaseConfigured || !user) return;
    let query = supabase.from("articles").select("*").order("updated_at", { ascending: false });
    if (profile?.role === "reporter") query = query.eq("author_id", user.id);
    const { data } = await query;
    setSubmissions(data || []);
  }


  async function loadManagedUsers() {
    if (!isSupabaseConfigured || profile?.role !== "super_admin") return;

    setUsersLoading(true);

    try {
      const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, role, is_approved, created_at")
      .order("created_at", { ascending: false });

      if (error) throw error;

      setManagedUsers(data || []);
      await loadEditorCategories();
    } catch (err) {
      setNotice(err.message || "Unable to load user accounts.");
    } finally {
      setUsersLoading(false);
    }
  }

  
  async function loadEditorCategories() {
    if (!isSupabaseConfigured) return;

    const role = profile?.role;

    if (role !== "super_admin" && role !== "editor") return;

    setCategoriesLoading(true);

    try {
      let query = supabase
        .from("editor_categories")
        .select("editor_id, category")
        .order("category");

      if (role === "editor") {
        query = query.eq("editor_id", user.id);
      }

      const { data, error } = await query;

      if (error) throw error;

      setEditorCategories(data || []);
    } catch (err) {
      setNotice(err.message || "Unable to load editor categories.");
    } finally {
      setCategoriesLoading(false);
    }
  }


  async function changeUserApproval(person, approved) {
    if (person.role === "super_admin") return;

    const { error } = await supabase.rpc("admin_set_account", {
      target_user_id: person.id,
      approved,
      assigned_role: person.role
    });

    if (error) {
      setNotice(error.message || "Unable to update account approval.");
      return;
    }

    setNotice(
      approved
        ? "Reporter approved successfully."
        : "Reporter approval revoked."
    );

    await loadManagedUsers();
  }

  async function promoteReporter(person) {
    if (!person.is_approved) {
      setNotice("Approve this reporter before promoting them to Editor.");
      return;
    }

    const { error } = await supabase.rpc("admin_set_account", {
      target_user_id: person.id,
      approved: true,
      assigned_role: "editor"
    });

    if (error) {
      setNotice(error.message || "Unable to promote reporter.");
      return;
    }

    setNotice(`${person.full_name || "Reporter"} has been promoted to Editor.`);

    await loadManagedUsers();
  }

  async function toggleEditorCategory(editorId, category, isAssigned) {
    const { error } = await supabase.rpc("admin_assign_editor_category", {
      target_editor_id: editorId,
      target_category: category,
      should_assign: !isAssigned
    });

    if (error) {
      setNotice(error.message || "Unable to update editor category.");
      return;
    }

    setNotice(
      isAssigned
        ? `${category} removed from editor.`
        : `${category} assigned to editor.`
    );

    await loadEditorCategories();
  }

  async function demoteEditor(person) {
    const assignedCategories = editorCategories.filter(
      item => item.editor_id === person.id
    );

    for (const item of assignedCategories) {
      const { error } = await supabase.rpc("admin_assign_editor_category", {
        target_editor_id: person.id,
        target_category: item.category,
        should_assign: false
      });

      if (error) {
        setNotice(error.message || "Unable to remove editor categories.");
        return;
      }
    }

    const { error } = await supabase.rpc("admin_set_account", {
      target_user_id: person.id,
      approved: person.is_approved,
      assigned_role: "reporter"
    });

    if (error) {
      setNotice(error.message || "Unable to change editor role.");
      return;
    }

    setNotice(`${person.full_name || "Editor"} is now a Reporter.`);
    await loadManagedUsers();
  }


  function go(next) {
  const superAdminPages = ["users", "editors", "reporters", "oversight"];

  if (superAdminPages.includes(next) && profile?.role !== "super_admin") {
    setNotice("Access denied. Super Administrator privileges are required.");
    return;
    }

    setPage(next);
    setMenuOpen(false);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  } 

  async function handleAuth(e) {
    e.preventDefault();
    if (!isSupabaseConfigured) { setNotice("Connect your Supabase project first. See the setup guide in the downloaded project."); return; }
    setLoading(true); setNotice("");
    try {
      if (authMode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email: authForm.email, password: authForm.password,
          options: { data: { full_name: authForm.name } }
        });
        if (error) throw error;
        setNotice(data.session ? "Account created. You can now sign in." : "Registration received. Check your email to confirm your account, then sign in.");
        setAuthMode("login");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: authForm.email, password: authForm.password });
        if (error) throw error;
        go("dashboard");
      }
    } catch (err) { setNotice(err.message || "Authentication failed."); }
    finally { setLoading(false); }
  }

  async function handleForgotPassword() {
    if (!authForm.email.trim()) {
      setNotice("Please enter your registered email address first.");
      return;
    }

    if (!isSupabaseConfigured) {
      setNotice("Supabase is not configured.");
      return;
    }

    setLoading(true);
    setNotice("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        authForm.email.trim(),
        {
          redirectTo: window.location.origin
        }
      );

      if (error) throw error;

      setNotice(
        "If an account exists with that email, a password recovery link will be sent. Please check your inbox."
      );

    } catch (err) {
      setNotice(err.message || "Unable to send password recovery email.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordReset(e) {
    e.preventDefault();

    if (newPassword.length < 8) {
      setNotice("Your password must be at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setNotice("The passwords do not match.");
      return;
    }

    setLoading(true);
    setNotice("");

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      setNotice("Password updated successfully. Please sign in with your new password.");

      setNewPassword("");
      setConfirmPassword("");

      await supabase.auth.signOut();
      setAuthMode("login");
      setPage("auth");

    } catch (err) {
      setNotice(err.message || "Unable to update your password.");
    } finally {
      setLoading(false);
    }
  }

  async function signOut() {
    if (isSupabaseConfigured) await supabase.auth.signOut();
    setUser(null); setProfile(null); setSubmissions([]); go("home");
  }

  
  async function saveArticle(e, submitForReview, publishImmediately = false) {
    e.preventDefault();

    if (!user || !isSupabaseConfigured) {
    setNotice("Please sign in before submitting an article.");
    return;
    }

    if (!articleForm.title.trim() || !articleForm.body.trim()) {
    setNotice("Add an article title and full story.");
    return;
    }

    setLoading(true);
    setNotice("");

    try {
      let imageUrl = null;

      if (imageFile) {
        if (
          !imageFile.type.startsWith("image/") ||
          imageFile.size > 5 * 1024 * 1024
        ) {
          throw new Error("Please choose an image under 5 MB.");
          }

        const safeName = `${user.id}/${Date.now()}-${slugify(imageFile.name)}`;

        const { error: uploadError } = await supabase.storage
          .from("article-images")
          .upload(safeName, imageFile, { upsert: false });

        if (uploadError) throw uploadError;

        const { data } = supabase.storage
          .from("article-images")
          .getPublicUrl(safeName);

        imageUrl = data.publicUrl;
      }

      
      const payload = {
        title: articleForm.title.trim(),
        slug: `${slugify(articleForm.title)}-${Date.now().toString().slice(-6)}`,
        excerpt: articleForm.excerpt.trim(),
        body: articleForm.body.trim(),
        category: articleForm.category,
        image_url: imageUrl,
        author_id: user.id,
        status: submitForReview
          ? "submitted"
          : publishImmediately
            ? "published"
            : "draft"
      };

      const { error } = await supabase
        .from("articles")
        .insert(payload);

      if (error) throw error;

      setArticleForm({
        title: "",
        excerpt: "",
        body: "",
        category: "Lifestyle"
      });

      setImageFile(null);

      setNotice(
        submitForReview
          ? "Your story has been sent to the editors for review."
          : publishImmediately
            ? "Your article has been published successfully."
            : "Draft saved."
      );

      await loadSubmissions();
      go("dashboard");

    } catch (err) {
      setNotice(err.message || "Could not save your article.");
    } finally {
      setLoading(false);
    }
  }


  
  function startEditingArticle(article) {
    const canEdit =
      isSuperAdmin ||
      (isEditor && editorCategories.some(
        item =>
          item.editor_id === user.id &&
          item.category === article.category
      ));

    if (!canEdit) {
      setNotice("You are not permitted to edit this article.");
      return;
    }

    setEditingArticleId(article.id);

    setArticleForm({
      title: article.title || "",
      excerpt: article.excerpt || "",
      body: article.body || "",
      category: article.category || "Lifestyle"
    });

    setImageFile(null);
    go("submit");
  }


  async function updateArticle(e) {
    e.preventDefault();

    const originalArticle = submissions.find(
      item => item.id === editingArticleId
    );

    const hasCategoryAccess = category =>
      editorCategories.some(
        item =>
          item.editor_id === user.id &&
          item.category === category
      );

    const canEdit =
      isSuperAdmin ||
      (
        profile?.role === "editor" &&
        originalArticle &&
        hasCategoryAccess(originalArticle.category) &&
        hasCategoryAccess(articleForm.category)
      );

    if (!editingArticleId || !canEdit) {
      setNotice("You are not permitted to edit this article.");
      return;
    }

    if (!articleForm.title.trim() || !articleForm.body.trim()) {
    setNotice("Add an article title and full story.");
    return;
    }

    setLoading(true);
    setNotice("");

    try {
      const payload = {
        title: articleForm.title.trim(),
        excerpt: articleForm.excerpt.trim(),
        body: articleForm.body.trim(),
        category: articleForm.category
      };

      if (imageFile) {
        if (
          !imageFile.type.startsWith("image/") ||
          imageFile.size > 5 * 1024 * 1024
        ) {
          throw new Error("Please choose an image under 5 MB.");
        }

        const safeName = `${user.id}/${Date.now()}-${slugify(imageFile.name)}`;

        const { error: uploadError } = await supabase.storage
          .from("article-images")
          .upload(safeName, imageFile, { upsert: false });

        if (uploadError) throw uploadError;

        const { data } = supabase.storage
          .from("article-images")
          .getPublicUrl(safeName);

        payload.image_url = data.publicUrl;
      }

      const { error } = await supabase
        .from("articles")
        .update(payload)
        .eq("id", editingArticleId);

      if (error) throw error;

      setEditingArticleId(null);
      setArticleForm({
        title: "",
        excerpt: "",
        body: "",
        category: "Lifestyle"
      });

      setImageFile(null);

      setNotice("Article updated successfully.");

      await loadSubmissions();
      await loadPublicArticles();

      go("dashboard");

    } catch (err) {
      setNotice(err.message || "Could not update article.");
    } finally {
      setLoading(false);
    }
  }


  
  async function changeArticleStatus(id, status) {
    const article = submissions.find(item => item.id === id);

    const hasCategoryAccess = category =>
      editorCategories.some(
        item =>
          item.editor_id === user.id &&
          item.category === category
      );

    const canManage =
      isSuperAdmin ||
      (
        profile?.role === "editor" &&
        article &&
        hasCategoryAccess(article.category)
      );

    if (!canManage) {
      setNotice("You are not permitted to change this article's status.");
      return;
    }

    const { error } = await supabase
      .from("articles")
      .update({
        status,
        published_at: status === "published"
          ? new Date().toISOString()
          : null
      })
      .eq("id", id);

    if (error) {
      setNotice(error.message);
      return;
    }

    setNotice(
      `Article ${status === "published" ? "published" : "unpublished"} successfully.`
    );

    await loadSubmissions();
    await loadPublicArticles();
  }


  async function deleteArticle(id) {
    if (!isSuperAdmin) return;

    const confirmed = window.confirm(
      "Are you sure you want to permanently delete this article?"
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("articles")
      .delete()
      .eq("id", id);

    if (error) {
      setNotice(error.message);
      return;
    }

    setNotice("Article deleted successfully.");

    await loadSubmissions();
    await loadPublicArticles();
  }


  async function reviewArticle(id, status) {
    const note = status === "revision_requested" ? window.prompt("What should the reporter revise?") : "";
    if (status === "revision_requested" && note === null) return;
    const { error } = await supabase.rpc("review_article", {
      target_article_id: id, next_status: status, editor_note: note || null
    });
    if (error) setNotice(error.message);
    else { setNotice(`Article ${status.replaceAll("_", " ")}.`); await loadSubmissions(); await loadPublicArticles(); }
  }

  const visibleArticles = useMemo(() => articles.filter(a => {
    const matchesCategory = activeCategory === "All" || a.category === activeCategory;
    const haystack = `${a.title} ${a.excerpt} ${a.category}`.toLowerCase();
    return matchesCategory && haystack.includes(search.toLowerCase());
  }), [articles, activeCategory, search]);

  const isSuperAdmin = profile?.role === "super_admin";
  const isAdmin = profile?.role === "admin";
  const isEditor = profile?.role === "editor" || isAdmin || isSuperAdmin;

  return <div className="app">
    <div className="topbar"><span>Independent digital media · Delta State, Nigeria</span><span>Stories that inform. Ideas that inspire.</span></div>
    <header className="header">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); go("home"); }}>
        <span className="brand-mark">USM</span><span><b>UNTOLD STORIES MEDIA</b><small>STORIES BEYOND THE HEADLINES</small></span>
      </a>
      <button className="mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu">{menuOpen ? <X/> : <Menu/>}</button>
      <nav className={menuOpen ? "nav open" : "nav"}>
        <button onClick={() => go("home")}>Home</button>
        <a href="#topics" onClick={() => setMenuOpen(false)}>Topics</a>
        <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
        <a href="#contact" onClick={() => setMenuOpen(false)}>Contact</a>
        <a className="portal-link" href={CONTACT.portal} target="_blank" rel="noreferrer">Student portal <ExternalLink size={13}/></a>
        {user ? <button className="nav-cta" onClick={() => go("dashboard")}>My newsroom</button> : <button className="nav-cta" onClick={() => { setAuthMode("login"); go("auth"); }}>Reporter login</button>}
      </nav>
    </header>

    {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")}><X size={15}/></button></div>}

    {page === "home" && <>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow">A broader view of the world around you</div>
          <h1>Stories that inform.<br/><em>Ideas that inspire.</em></h1>
          <p>Discover useful information and fresh perspectives across lifestyle, education, business, health and many other topics.</p>
          <div className="hero-actions"><a className="button gold" href="#latest">Explore stories <ArrowRight size={16}/></a><button className="button ghost" onClick={() => { setAuthMode("register"); go("auth"); }}>Become a contributor</button></div>
        </div>
        <div className="hero-art"><div className="hero-art-label">UNTOLD STORIES / DIGITAL MEDIA</div><div className="hero-art-title">Beyond<br/>the obvious.</div><div className="hero-art-bottom"><span>Curiosity</span><span>Knowledge</span><span>Perspective</span></div></div>
      </section>

      <section className="ticker"><b>OUR COVERAGE</b><span>LIFESTYLE</span><i>✦</i><span>EDUCATION</span><i>✦</i><span>BUSINESS</span><i>✦</i><span>HEALTH</span><i>✦</i><span>TECHNOLOGY</span><i>✦</i><span>ENTERTAINMENT</span></section>

      <section className="section" id="latest">
        <div className="section-heading"><div><div className="eyebrow">THE LATEST</div><h2>Stories worth your time</h2><p>Read published articles from our contributors.</p></div></div>
        <div className="search-row"><div className="search-box"><Search size={17}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search stories, topics or keywords"/></div></div>
        <div className="chips">{["All", ...CATEGORIES].map(c => <button key={c} className={activeCategory === c ? "chip active" : "chip"} onClick={() => setActiveCategory(c)}>{c}</button>)}</div>
        {visibleArticles.length ? <div className="article-grid">{visibleArticles.map(a => <article className="article-card" key={a.id} onClick={() => { setSelectedArticle(a); go("article"); }}>
          {a.image_url ? <img src={a.image_url} alt="" className="article-image"/> : <div className="article-placeholder"><Newspaper size={34}/><span>{a.category}</span></div>}
          <div className="article-content"><div className="category">{a.category}</div><h3>{a.title}</h3><p>{a.excerpt || a.body?.slice(0,130)}</p><span className="read-more">Read story <ArrowRight size={14}/></span></div>
        </article>)}</div> : <div className="empty"><BookOpen size={30}/><h3>No published stories yet</h3><p>Our newsroom is getting ready. Check back soon for new stories.</p></div>}
      </section>

      <section className="topic-section" id="topics"><div className="section-heading"><div><div className="eyebrow">EXPLORE BY INTEREST</div><h2>Many topics. One destination.</h2></div></div>
        <div className="topic-grid">
          <button onClick={() => {setActiveCategory("Lifestyle"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><UserRound/><b>Lifestyle</b><span>Everyday living, culture and personal growth</span></button>
          <button onClick={() => {setActiveCategory("Education"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><GraduationCap/><b>Education</b><span>Learning, skills and academic opportunities</span></button>
          <button onClick={() => {setActiveCategory("Business"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><BriefcaseBusiness/><b>Business</b><span>Entrepreneurship, money and the marketplace</span></button>
          <button onClick={() => {setActiveCategory("Health"); document.getElementById("latest")?.scrollIntoView({behavior:"smooth"});}}><HeartPulse/><b>Health</b><span>Wellbeing information from reliable sources</span></button>
        </div>
      </section>

      <section className="about-band" id="about"><div className="about-inner"><div className="eyebrow">ABOUT UNTOLD STORIES MEDIA</div><h2>Information for curious minds.</h2><p>Untold Stories Media is a digital media platform sharing informative, engaging and responsible content across lifestyle, education, business, health and other areas of interest. Our goal is to make useful information easier to discover and understand.</p><button className="button gold" onClick={() => {setAuthMode("register");go("auth");}}>Write with us <ArrowRight size={16}/></button></div></section>
      <section className="contributor-cta"><div><div className="eyebrow">JOIN THE NEWSROOM</div><h2>Have a story worth sharing?</h2><p>Register as a contributor and send your article to our editorial team. Stories are reviewed before publication.</p></div><button className="button navy" onClick={() => {setAuthMode("register");go("auth");}}>Register as a reporter <ArrowRight size={16}/></button></section>
    </>}

    {page === "auth" && <main className="portal-page"><div className="auth-card"><div className="eyebrow">CONTRIBUTOR PORTAL</div><h1>{authMode === "register" ? "Create your reporter account" : "Welcome back"}</h1><p>{authMode === "register" ? "Join the contributor community. Your account starts with reporter access." : "Sign in to manage your stories and submissions."}</p>
      <form onSubmit={handleAuth} className="form">
        {authMode === "register" && <label>Full name<input required value={authForm.name} onChange={e => setAuthForm({...authForm,name:e.target.value})} placeholder="Your full name"/></label>}
        <label>
          Email address
          <input
            required
            type="email"
            value={authForm.email}
            onChange={e => setAuthForm({...authForm, email:e.target.value})}
            placeholder="you@example.com"
          />
        </label>

        <label>
          Password
          <input
            required
            minLength="8"
            type="password"
            value={authForm.password}
            onChange={e => setAuthForm({...authForm, password:e.target.value})}
            placeholder="At least 8 characters"
          />
        </label>

        {authMode === "login" && (
          <div className="forgot-password">
            <button type="button" onClick={handleForgotPassword}>
              Forgot Password?
            </button>
          </div>
        )}
        <button className="button navy full" disabled={loading}>{loading ? "Please wait…" : authMode === "register" ? "Create account" : "Sign in"} <ArrowRight size={16}/></button>
      </form>
      <p className="switch-auth">{authMode === "register" ? "Already registered?" : "New to the newsroom?"} <button onClick={() => setAuthMode(authMode === "register" ? "login" : "register")}>{authMode === "register" ? "Sign in" : "Create reporter account"}</button></p>
      <p className="small-note">Reporter accounts cannot publish directly. Every submitted article must be reviewed by an editor.</p>
    </div></main>}

{page === "reset-password" && (
  <main className="portal-page">
    <div className="auth-card">
      <div className="eyebrow">ACCOUNT RECOVERY</div>

      <h1>Reset your password</h1>

      <p>Enter and confirm your new password below.</p>

      <form onSubmit={handlePasswordReset} className="form">
        <label>
          New password
          <input
            required
            minLength="8"
            type="password"
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
        </label>

        <label>
          Confirm new password
          <input
            required
            minLength="8"
            type="password"
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
            placeholder="Enter password again"
          />
        </label>

        <button className="button navy full" disabled={loading}>
          {loading ? "Updating..." : "Update password"}
          <ArrowRight size={16} />
        </button>
      </form>
    </div>
  </main>
)}
    
{page === "dashboard" && (
  <main className="dashboard-page">
    <div className="dashboard-top">
      <div>
        <div className="eyebrow">
          {isSuperAdmin ? "SUPER ADMINISTRATION" : "CONTRIBUTOR WORKSPACE"}
        </div>
        <h1>
          {isSuperAdmin
            ? "Super Administrator Dashboard"
            : isAdmin
            ? "Administrator Dashboard"
            : isEditor
            ? "Editorial Dashboard"
            : "My Reporter Dashboard"}
        </h1>
        <p>{user?.email} · {profile?.role || "Loading role…"}</p>
      </div>
      <button className="button light" onClick={signOut}>
        <LogOut size={16}/> Sign out
      </button>
    </div>

    {!isSupabaseConfigured ? (
      <div className="empty">
        Connect Supabase to activate accounts and the editorial dashboard.
      </div>
    ) : (
      <>
        {isSuperAdmin && (
          <section className="submission-list" style={{ marginTop: 24 }}>
            <h2>Platform Management</h2>
            <p>Manage the people and editorial structure of Untold Stories Media.</p>

            <div className="topic-grid">
              <button onClick={() => go("users")}>
                <b>User Management</b>
                <span>Manage administrators, editors and reporters.</span>
              </button>

              <button onClick={() => go("editors")}>
                <b>Editor Management</b>
                <span>Manage editorial roles and category assignments.</span>
              </button>

              <button onClick={() => go("reporters")}>
                <b>Reporter Management</b>
                <span>Review reporter accounts and approval status.</span>
              </button>

              <button onClick={() => go("oversight")}>
                <b>Editorial Oversight</b>
                <span>Monitor submissions and published stories.</span>
              </button>
            </div>
          </section>
        )}

        <div className="dashboard-actions">
          {user && ["reporter", "editor", "admin", "super_admin"].includes(profile?.role) && (
            <button className="button gold" onClick={() => go("submit")}>
              <Send size={16}/>
              {isSuperAdmin || isEditor ? "Write an Article" : "Submit a Story"}
            </button>
          )}

          <button className="button light" onClick={loadSubmissions}>
            Refresh submissions
          </button>
        </div>

        <div className="stats-row">
          <div>
            <span>{submissions.length}</span>
            <small>{isEditor ? "Total submissions" : "My submissions"}</small>
          </div>
          <div>
            <span>{submissions.filter(a => a.status === "submitted").length}</span>
            <small>Awaiting review</small>
          </div>
          <div>
            <span>{submissions.filter(a => a.status === "published").length}</span>
            <small>Published</small>
          </div>
        </div>

        <div className="submission-list">
          <h2>{isEditor ? "Editorial Queue" : "Your Articles"}</h2>

          {submissions.length === 0 ? (
            <div className="empty">
              <Clock3/>
              <p>No submissions yet.</p>
            </div>
          ) : (
            submissions.map(a => (
              <div className="submission" key={a.id}>
                <div>
                  <div className="category">{a.category}</div>
                  <h3>{a.title}</h3>
                  <p>{a.excerpt}</p>
                  <span className={`status ${a.status}`}>
                    {a.status.replaceAll("_", " ")}
                  </span>
                  {a.editor_note && (
                    <p className="editor-note">
                      Editor's note: {a.editor_note}
                    </p>
                  )}
                </div>

                {isEditor && a.status === "submitted" && (
                  <div className="review-actions">
                    <button onClick={() => reviewArticle(a.id, "published")} className="approve">
                      Publish
                    </button>
                    <button onClick={() => reviewArticle(a.id, "revision_requested")} className="revise">
                      Request revision
                    </button>
                    <button onClick={() => reviewArticle(a.id, "rejected")} className="reject">
                      Reject
                    </button>
                  </div>
                )}

                {(
                  isSuperAdmin ||
                  (
                    profile?.role === "editor" &&
                    editorCategories.some(
                      item =>
                        item.editor_id === user.id &&
                        item.category === a.category
                    )
                  )
                ) && (
                  <div className="review-actions">
                    <button
                      className="approve"
                      onClick={() => startEditingArticle(a)}
                    >
                      Edit Article
                    </button>

                    {a.status === "published" ? (
                      <button
                        className="revise"
                        onClick={() => changeArticleStatus(a.id, "draft")}
                      >
                        Unpublish
                      </button>
                    ) : (
                      <button
                        className="approve"
                        onClick={() => changeArticleStatus(a.id, "published")}
                      >
                        Publish
                      </button>
                    )}

                    {isSuperAdmin && (
                      <button
                        className="reject"
                        onClick={() => deleteArticle(a.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </>
    )}
  </main>
)}
 

{page === "users" && profile?.role === "super_admin" && (
  <main className="dashboard-page">
    <div className="dashboard-top">
      <div>
        <div className="eyebrow">SUPER ADMINISTRATION</div>
        <h1>User Management</h1>
        <p>Manage all registered Untold Stories Media accounts.</p>
      </div>

      <button className="button light" onClick={() => go("dashboard")}>
        Back to Dashboard
      </button>
    </div>

    <div className="dashboard-actions">
      <button className="button light" onClick={loadManagedUsers}>
        Refresh Users
      </button>
    </div>

    <div className="submission-list">
      <h2>Registered Accounts ({managedUsers.length})</h2>

      {usersLoading ? (
        <div className="empty">Loading user accounts...</div>
      ) : managedUsers.length === 0 ? (
        <div className="empty">No user accounts found.</div>
      ) : (
        managedUsers.map(person => (
          <div className="submission" key={person.id}>
            <div>
              <h3>{person.full_name || "Unnamed User"}</h3>
              <p>Account ID: {person.id}</p>
              <span className="status">{person.role}</span>
              <p>
                Approval: {person.is_approved ? "Approved" : "Pending"}
              </p>
              <p>
                Registered: {new Date(person.created_at).toLocaleDateString()}
              </p>
            </div>
          </div>
        ))
      )}
    </div>
  </main>
)}

{page === "editors" && profile?.role === "super_admin" && (
  <main className="dashboard-page">
    <div className="dashboard-top">
      <div>
        <div className="eyebrow">SUPER ADMINISTRATION</div>
        <h1>Editor Management</h1>
        <p>Manage editorial team members and their category assignments.</p>
      </div>

      <button className="button light" onClick={() => go("dashboard")}>
        Back to Dashboard
      </button>
    </div>

    <div className="dashboard-actions">
      <button className="button light" onClick={loadManagedUsers}>
        Refresh Editors
      </button>
    </div>

    <div className="submission-list">
      <h2>Approved Reporters Available for Promotion</h2>

      {managedUsers.filter(
        person => person.role === "reporter" && person.is_approved
      ).length === 0 ? (
        <div className="empty">No approved reporters available.</div>
      ) : (
        managedUsers
          .filter(person => person.role === "reporter" && person.is_approved)
          .map(person => (
            <div className="submission" key={person.id}>
              <div>
                <h3>{person.full_name || "Unnamed Reporter"}</h3>
                <span className="status">Approved Reporter</span>
              </div>

              <button
                className="button primary"
                onClick={() => promoteReporter(person)}
              >
                Promote to Editor
              </button>
            </div>
          ))
      )}
    </div>

    <div className="submission-list">
      <h2>
        Registered Editors (
        {managedUsers.filter(person => person.role === "editor").length}
        )
      </h2>

      {usersLoading ? (
        <div className="empty">Loading editors...</div>
      ) : managedUsers.filter(person => person.role === "editor").length === 0 ? (
        <div className="empty">No editor accounts found.</div>
      ) : (
        managedUsers
          .filter(person => person.role === "editor")
          .map(person => (
            <div className="submission" key={person.id}>
              <div>
                <h3>{person.full_name || "Unnamed Editor"}</h3>
                <p>Account ID: {person.id}</p>

                <div className="editor-category-management">
                  <strong>Assigned Categories</strong>

                  {categoriesLoading ? (
                    <p>Loading categories...</p>
                  ) : (
                    <div className="category-options">
                      {CATEGORIES.map(category => {
                        const isAssigned = editorCategories.some(
                          item =>
                            item.editor_id === person.id &&
                            item.category === category
                        );

                        return (
                          <label key={category}>
                            <input
                              type="checkbox"
                              checked={isAssigned}
                              onChange={() =>
                                toggleEditorCategory(person.id, category, isAssigned)
                              }
                              disabled={!person.is_approved}
                            />
                            {category}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <span className="status">
                  {person.is_approved ? "Approved" : "Pending"}
                </span>

                <p>
                  Registered:{" "}
                  {new Date(person.created_at).toLocaleDateString()}
                </p>
              </div>

              <div className="dashboard-actions">
                {person.is_approved ? (
                  <button
                    className="button light"
                    onClick={() => changeUserApproval(person, false)}
                  >
                    Suspend Editor
                  </button>
                ) : (
                  <button
                    className="button primary"
                    onClick={() => changeUserApproval(person, true)}
                  >
                    Approve Editor
                  </button>
                )}
                  <button
                    className="button light"
                    onClick={() => {
                      if (window.confirm("Are you sure you want to demote this editor to Reporter?")) {
                        demoteEditor(person);
                      }
                    }}
                  >
                    Demote to Reporter
                  </button>
              </div>
            </div>
          ))
      )}
    </div>
  </main>
)}

{page === "reporters" && profile?.role === "super_admin" && (
  <main className="dashboard-page">
    <div className="dashboard-top">
      <div>
        <div className="eyebrow">SUPER ADMINISTRATION</div>
        <h1>Reporter Management</h1>
        <p>Review and manage reporter account approvals.</p>
      </div>

      <button className="button light" onClick={() => go("dashboard")}>
        Back to Dashboard
      </button>
    </div>

    <div className="dashboard-actions">
      <button className="button light" onClick={loadManagedUsers}>
        Refresh Reporters
      </button>
    </div>

    <div className="submission-list">
      <h2>
        Registered Reporters (
        {managedUsers.filter(person => person.role === "reporter").length}
        )
      </h2>

      {usersLoading ? (
        <div className="empty">Loading reporters...</div>
      ) : managedUsers.filter(person => person.role === "reporter").length === 0 ? (
        <div className="empty">No reporter accounts found.</div>
      ) : (
        managedUsers
          .filter(person => person.role === "reporter")
          .map(person => (
            <div className="submission" key={person.id}>
              <div>
                <h3>{person.full_name || "Unnamed Reporter"}</h3>
                <p>Account ID: {person.id}</p>

                <span className="status">
                  {person.is_approved ? "Approved" : "Pending"}
                </span>

                <p>
                  Registered:{" "}
                  {new Date(person.created_at).toLocaleDateString()}
                </p>
              </div>

              <div className="dashboard-actions">
                {person.is_approved ? (
                  <button
                    className="button light"
                    onClick={() => changeUserApproval(person, false)}
                  >
                    Suspend Reporter
                  </button>
                ) : (
                  <button
                    className="button primary"
                    onClick={() => changeUserApproval(person, true)}
                  >
                    Approve Reporter
                  </button>
                )}
              </div>
            </div>
          ))
      )}
    </div>
  </main>
)}


{page === "oversight" && profile?.role === "super_admin" && (
  <main className="dashboard-page">
    <div className="dashboard-top">
      <div>
        <div className="eyebrow">SUPER ADMINISTRATION</div>
        <h1>Editorial Oversight</h1>
        <p>Monitor, review and manage all submitted and published stories.</p>
      </div>

      <button className="button light" onClick={() => go("dashboard")}>
        Back to Dashboard
      </button>
    </div>

    <div className="dashboard-actions">
      <button className="button light" onClick={loadSubmissions}>
        Refresh Editorial Queue
      </button>
    </div>

    <div className="stats-row">
      <div>
        <span>{submissions.length}</span>
        <small>Total submissions</small>
      </div>

      <div>
        <span>
          {submissions.filter(a => a.status === "submitted").length}
        </span>
        <small>Awaiting review</small>
      </div>

      <div>
        <span>
          {submissions.filter(a => a.status === "published").length}
        </span>
        <small>Published</small>
      </div>
    </div>

    <div className="submission-list">
      <h2>All Editorial Submissions</h2>

      {submissions.length === 0 ? (
        <div className="empty">
          <Clock3 />
          <p>No submissions found.</p>
        </div>
      ) : (
        submissions.map(a => (
          <div className="submission" key={a.id}>
            <div>
              <div className="category">{a.category}</div>
              <h3>{a.title}</h3>
              <p>{a.excerpt}</p>

              <span className={`status ${a.status}`}>
                {a.status.replaceAll("_", " ")}
              </span>

              {a.editor_note && (
                <p className="editor-note">
                  Editor's note: {a.editor_note}
                </p>
              )}
            </div>

            <div className="review-actions">
              <button
                className="approve"
                onClick={() => startEditingArticle(a)}
              >
                Edit Article
              </button>

              {a.status === "published" ? (
                <button
                  className="revise"
                  onClick={() => changeArticleStatus(a.id, "draft")}
                >
                  Unpublish
                </button>
              ) : (
                <button
                  className="approve"
                  onClick={() => changeArticleStatus(a.id, "published")}
                >
                  Publish
                </button>
              )}

              <button
                className="reject"
                onClick={() => deleteArticle(a.id)}
              >
                Delete
              </button>
            </div>
          </div>
        ))
      )}
    </div>
  </main>
)}


{page === "submit" && (
  <main className="portal-page">
        <div className="auth-card wide">
          <div className="eyebrow">
            {isSuperAdmin ? "FOUNDER EDITORIAL DESK" : "NEW CONTRIBUTION"}
          </div>

          <h1>
            {isSuperAdmin ? "Write an Article" : "Submit an article"}
          </h1>

          <p>
            {isSuperAdmin
              ? "Create, save and publish articles directly on Untold Stories Media."
              : "Give the editors enough information to review your story. Your submission will not appear publicly until approved."}
          </p>

          <form
            className="form"
            onSubmit={
              editingArticleId
                ? updateArticle
                : e => saveArticle(e, !isSuperAdmin, isSuperAdmin)
            }   
          >
            <label>
              Article headline
              <input
                required
                maxLength="150"
                value={articleForm.title}
                onChange={e => setArticleForm({...articleForm, title:e.target.value})}
                placeholder="Write a clear, engaging headline"
              />
            </label>

            <label>
              Category
              <select
                value={articleForm.category}
                onChange={e => setArticleForm({...articleForm, category:e.target.value})}
              >
                {(
                  profile?.role === "editor"
                    ? editorCategories
                        .filter(item => item.editor_id === user.id)
                        .map(item => item.category)
                    : CATEGORIES
                ).map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Short summary
              <textarea
                rows="2"
                maxLength="280"
                value={articleForm.excerpt}
                onChange={e => setArticleForm({...articleForm, excerpt:e.target.value})}
                placeholder="Summarise the article"
              />
            </label>

            <label>
              Full article
              <textarea
                required
                rows="12"
                value={articleForm.body}
                onChange={e => setArticleForm({...articleForm, body:e.target.value})}
                placeholder="Write your full article here."
              />
            </label>

            <label className="upload-label">
              <ImagePlus size={18}/> Featured image (optional)
              <input
                type="file"
                accept="image/*"
                onChange={e => setImageFile(e.target.files?.[0] || null)}
              />
              <small>Image file, maximum 5 MB.</small>
            </label>

            <div className="form-actions">
              <button
                type="button"
                className="button light"
                onClick={e => saveArticle(e, false, false)}
              >
                Save draft
              </button>

              <button className="button navy" disabled={loading}>
                {loading
                  ? "Saving…"
                  : editingArticleId
                    ? "Save Changes"
                    : isSuperAdmin
                      ? "Publish Article"
                      : "Submit for editorial review"}
                <Send size={15}/>
              </button>
            </div>
          </form>
        </div>
  </main>
)}


    {page === "article" && selectedArticle && <main className="article-page"><button className="back-link" onClick={()=>go("home")}>← Back to stories</button><div className="category">{selectedArticle.category}</div><h1>{selectedArticle.title}</h1><p className="article-deck">{selectedArticle.excerpt}</p>{selectedArticle.image_url && <img className="article-hero-image" src={selectedArticle.image_url} alt=""/>}<div className="article-body">{selectedArticle.body?.split("\n").filter(Boolean).map((p,i)=><p key={i}>{p}</p>)}</div></main>}

    <footer id="contact"><div className="footer-grid"><div><div className="brand footer-brand"><span className="brand-mark">USM</span><span><b>UNTOLD STORIES MEDIA</b><small>STORIES BEYOND THE HEADLINES</small></span></div><p>Informative stories and perspectives across the topics that matter.</p></div><div><h4>Explore</h4><a href="#topics">Topics</a><button onClick={()=>go("auth")}>Reporter portal</button><a href={CONTACT.portal} target="_blank" rel="noreferrer">Student login portal</a></div><div><h4>Contact</h4><p>{CONTACT.address}</p><a href={`tel:${CONTACT.phone.replaceAll(" ","")}`}>{CONTACT.phone}</a><a href={`mailto:${CONTACT.schoolEmail}`}>{CONTACT.schoolEmail}</a><a href={`mailto:${CONTACT.mediaEmail}`}>{CONTACT.mediaEmail}</a></div></div><div className="footer-bottom"><span>© {new Date().getFullYear()} Untold Stories Media</span><span>Independent digital media platform</span></div></footer>
  </div>;
}

export default App;
