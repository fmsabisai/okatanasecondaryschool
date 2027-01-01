import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, Link } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import RAGChatWidget from './components/RAGChatWidget.jsx';
import DemoBar from './components/DemoBar.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import TimetableViewer from './components/TimetableViewer.jsx';
import NoticeBoard from './components/NoticeBoard.jsx';
import { Spinner } from './components/ui.jsx';
import Home from './pages/public/Home.jsx';
import { useSession } from './context/SessionContext.jsx';
import { ROLE_HOME, ROLES } from './services/authService.js';

const HostelLife = lazy(() => import('./pages/public/HostelLife.jsx'));
const ExtraCurricular = lazy(() => import('./pages/public/ExtraCurricular.jsx'));
const StaffDirectory = lazy(() => import('./pages/public/StaffDirectory.jsx'));
const LRCPage = lazy(() => import('./pages/public/LRCPage.jsx'));
const GalleryTour = lazy(() => import('./pages/public/GalleryTour.jsx'));
const Login = lazy(() => import('./pages/portals/Login.jsx'));
const StaffStart = lazy(() => import('./pages/portals/StaffStart.jsx'));
const PrincipalDashboard = lazy(() => import('./pages/portals/PrincipalDashboard.jsx'));
const TeacherPortal = lazy(() => import('./pages/portals/TeacherPortal.jsx'));
const LearnerPortal = lazy(() => import('./pages/portals/LearnerPortal.jsx'));
const ParentPortal = lazy(() => import('./pages/portals/ParentPortal.jsx'));
const HostelPortal = lazy(() => import('./pages/portals/HostelPortal.jsx'));
const Guide = lazy(() => import('./pages/public/Guide.jsx'));
const BoardPage = lazy(() => import('./pages/public/BoardPage.jsx'));

const PAGE_TITLES = {
  '/': 'Okatana Secondary School · Striving for Success',
  '/notices': 'Notice Board · Okatana Secondary School',
  '/timetables': 'Class Timetables · Okatana Secondary School',
  '/hostel': 'Hostel & Boarding · Okatana Secondary School',
  '/extra-curricular': 'Extra-Curricular · Okatana Secondary School',
  '/staff': 'Staff Directory · Okatana Secondary School',
  '/lrc': 'Learner Representative Council · Okatana Secondary School',
  '/gallery': 'Gallery & Campus Tour · Okatana Secondary School',
  '/guide': 'Guide · Okatana Secondary School',
  '/board': 'School Board · Okatana Secondary School',
  '/portal/login': 'Portal Login · Okatana Secondary School'
};

function ScrollAndTitle() {
  const location = useLocation();
  useEffect(() => {
    if (location.hash && location.pathname.startsWith('/guide/')) return;
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    document.title = PAGE_TITLES[location.pathname] || 'Okatana Secondary School Portal';
  }, [location.pathname]);
  return null;
}

/** The Family Hub: learners go to their own side, parents to theirs. Old links keep their section. */
function FamilyHub() {
  const { status, roles } = useSession();
  const location = useLocation();
  if (status === 'loading') return <Spinner label="Checking your account" />;
  if (status !== 'signedIn') return <Navigate to="/portal/login" replace />;
  const isLearner = roles.includes(ROLES.LEARNER);
  const params = new URLSearchParams(location.search);
  const renamed = isLearner ? { home: 'dashboard' } : { home: 'overview', gradebook: 'results', notices: 'announcements' };
  const section = params.get('section');
  if (section && renamed[section]) params.set('section', renamed[section]);
  const search = params.toString();
  return <Navigate to={`${isLearner ? '/portal/learner' : '/portal/parent'}${search ? `?${search}` : ''}`} replace />;
}

function PortalRedirect() {
  const { status, role } = useSession();
  if (status === 'loading') return <Spinner label="Checking your account" />;
  if (status !== 'signedIn') return <Navigate to="/portal/login" replace />;
  return <Navigate to={ROLE_HOME[role] || '/portal/login'} replace />;
}

function TimetablesPage() {
  return (
    <main className="page">
      <header className="page-hero page-hero--compact">
        <p className="eyebrow">Academics</p>
        <h1>Class timetables</h1>
        <p className="lede">Pick a class to see its weekly timetable. Tap any lesson for the teacher and venue.</p>
      </header>
      <section className="container section">
        <TimetableViewer allowClassPicker />
      </section>
    </main>
  );
}

function NoticesPage() {
  return (
    <main className="page">
      <header className="page-hero page-hero--compact">
        <p className="eyebrow">News</p>
        <h1>Notice board</h1>
        <p className="lede">Official announcements from the principal's office.</p>
      </header>
      <section className="container section">
        <NoticeBoard maxItems={50} showFilters />
      </section>
    </main>
  );
}

function NotFound() {
  return (
    <main className="page">
      <section className="container section empty-page">
        <p className="eyebrow">404</p>
        <h1>We couldn't find that page</h1>
        <p>The link may be old or mistyped.</p>
        <Link className="button" to="/">
          Back to the homepage
        </Link>
      </section>
    </main>
  );
}

export default function App() {
  const location = useLocation();
  const inPortal = location.pathname.startsWith('/portal');

  return (
    <div className={`app-shell ${inPortal ? 'app-shell--portal' : ''}`}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <ScrollAndTitle />
      <DemoBar />
      <Navbar />
      <div id="main-content">
        <ErrorBoundary resetKey={location.pathname + location.search}>
        <Suspense fallback={<Spinner label="Loading" />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/notices" element={<NoticesPage />} />
            <Route path="/timetables" element={<TimetablesPage />} />
            <Route path="/hostel" element={<HostelLife />} />
            <Route path="/extra-curricular" element={<ExtraCurricular />} />
            <Route path="/staff" element={<StaffDirectory />} />
            <Route path="/lrc" element={<LRCPage />} />
            <Route path="/gallery" element={<GalleryTour />} />
            <Route path="/board" element={<BoardPage />} />
            <Route path="/guide" element={<Guide />} />
            <Route path="/guide/:id" element={<Guide />} />

            <Route path="/portal" element={<PortalRedirect />} />
            <Route path="/portal/login" element={<Login />} />
            {/* Teachers who sign in for the first time, or wait for the principal's office. */}
            <Route path="/portal/start" element={<StaffStart />} />
            <Route
              path="/portal/principal/*"
              element={
                <ProtectedRoute roles={[ROLES.PRINCIPAL]}>
                  <PrincipalDashboard mode="principal" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/portal/admin/*"
              element={
                <ProtectedRoute roles={[ROLES.ADMIN]}>
                  <PrincipalDashboard mode="admin" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/portal/hostel/*"
              element={
                <ProtectedRoute roles={[ROLES.HOSTEL]}>
                  <HostelPortal />
                </ProtectedRoute>
              }
            />
            <Route
              path="/portal/teacher/*"
              element={
                <ProtectedRoute roles={[ROLES.TEACHER, ROLES.PRINCIPAL]}>
                  <TeacherPortal />
                </ProtectedRoute>
              }
            />
            <Route
              path="/portal/learner/*"
              element={
                <ProtectedRoute roles={[ROLES.LEARNER]}>
                  <LearnerPortal />
                </ProtectedRoute>
              }
            />
            <Route
              path="/portal/parent/*"
              element={
                <ProtectedRoute roles={[ROLES.PARENT]} requireVerifiedEmail>
                  <ParentPortal />
                </ProtectedRoute>
              }
            />
            {/* The address of the Family Hub: opens the learner or the parent side. */}
            <Route path="/portal/family/*" element={<FamilyHub />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
        </ErrorBoundary>
      </div>
      {!inPortal && <Footer />}
      {!inPortal && <RAGChatWidget />}
    </div>
  );
}
