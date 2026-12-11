import { assessmentNextEligibleMillis } from "./utils/assessmentCooldown.mjs";
import { preferredCounselorLabel } from "./utils/preferredCounselorLabel.mjs";
import { isCollegeCounselorStudent, isRegisteredAssignedOrFormerStudent } from "./utils/collegeCounselorStudentAccess.mjs";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Login from "./pages/auth/Login";
import Register from "./pages/auth/Register";
import PrivacyNotice from "./pages/auth/PrivacyNotice";
import PrivacyEntryModal from "./components/PrivacyEntryModal";
import ForgotPassword from "./pages/auth/ForgotPassword";
import ResetPassword from "./pages/auth/ResetPassword";
import EmailConfirmation from "./pages/auth/EmailConfirmation";
import { COLLEGE_OPTIONS, collegePrograms, canonicalCollegeName } from "./config/collegeRoster";
import { REFERRAL_NATURE_OPTIONS, normalizeReferralNature, validateReferralReason, isFinalReferralStatus } from "./utils/referralFields.mjs";
import {
  COUNSELING_CONCERNS,
  COUNSELING_URGENCY_LEGEND,
  counselingUrgencyForConcern,
  counselingUrgencyRank,
  counselingUrgencyLabel,
  isRoleConflictRelevantConcern
} from "./config/counselingUrgency";
import { Protected, RoleProtected } from "./components/RouteGuards";
import { readScreenId, screenRouteWithParams } from "./utils/screenDeepLink.mjs";
import {
  submitAssessment
} from "./services/assessmentService";
import { useAssessmentDraft } from "./hooks/useAssessmentDraft";
import {
  PH_MOBILE_FORMAT_ERROR,
  PH_MOBILE_INPUT_PATTERN,
  sanitizePhilippineMobileInput,
  normalizePhilippineMobile,
  areSamePhilippineMobileNumbers
} from "./utils/philippineMobile";

import { updateAssessmentCase, updateAssessmentCaseRemarks } from "./services/assessmentCaseService";

import {
  useRows,
  useDocumentRow,
  rowsAreLoading,
  firstRowsError
} from "./hooks/useRows";

import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate
} from "react-router-dom";

import {
  Activity,
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FileText,
  MessageCircle,
  Shield,
  Star,
  User,
  Users,
  UserPlus,
  Trash2
} from "lucide-react";

import { useAuth } from "./context/AuthContext";
import { deleteTestStudentAccount } from "./services/studentDeletionService";
import Layout from "./components/Layout";
import CounselorTransfers from "./pages/counselor/CounselorTransfers";
import TransferSuccessDialog from "./components/TransferSuccessDialog";
import IndividualInventory from "./pages/counselor/IndividualInventory";
import WalkInCounselingHistory from "./components/WalkInCounselingHistory";
import { useStudentWalkInsV19, StudentWalkInRecordsV19 } from "./components/StudentWalkInRecordsV19";
import { api } from "./services/api";
import { resolveWalkInNotificationTarget } from "./utils/walkInNotificationV49.mjs";
import { manilaDateKey, nextDateKey, isConfirmedScheduleStatus, scheduleDayBuckets, scheduleDateFromSearch } from "./utils/scheduleReminders.mjs";
import StudentVacantTime from "./components/StudentVacantTime";
import { bookFollowupSession, listCaseSessions } from "./services/followupSessionService";
import { getSessionPrivateNotes, saveSessionPrivateNotes, saveSessionRemarks, updateFollowupSession, bookFollowupFromSession } from "./services/sessionService";
import { getCounselingStudentVacantSlots } from "./services/studentAvailabilityService";
import { isStudentVacantAt } from "./utils/studentAvailability.mjs";
import { useReportsAnalytics } from "./hooks/useReportsAnalyticsV18";

import Home from "./components/Home";
import UserProfileFullScreen from "./components/UserProfileFullScreen";
import PWAStatus from "./components/PWAStatus";
import "./counseling-calendar.css";
import "./staff-feature-access.css";
import "./phase9-monitoring.css";

import {
  submitReferral,
  getReferralSlip,
  updateReferral,
  getReferralNotes,
  saveReferralNotes
} from "./services/referralService";

import {
  requestCounselorTransfer as submitOneTimeCounselorTransfer
} from "./services/transferService";

import {
  markNotificationRead,
  createNotification,
  markAllNotificationsRead,
  clearNotification,
  clearReadNotifications,
  clearAllNotifications
} from "./services/notificationService";

import {
  submitMindTrackFeedback,
  listMyMindTrackFeedback,
  listAdminMindTrackFeedback
} from "./services/feedbackService";
import {
  approveMindTrackAccount,
  rejectMindTrackAccount // MINDTRACK_REJECT_APPROVAL_V1
} from "./services/accountApprovalService";

import {
  submitCounselingRequest,
  editCounselingRequest,
  updateCounselingRequest,
  getCounselingNotes,
  saveCounselingNotes
} from "./services/counselingService";

import {
  calculateAssessment,
  dass21Choices,
  dass21Questions,
  DASS21_TITLE,
  gad7Choices,
  gad7Questions,
  GAD7_TITLE,
  phq9Choices,
  phq9DifficultyChoices,
  phq9Questions,
  PHQ9_TITLE,
  scoredQuestionIds,
  who5Choices,
  who5Questions,
  WHO5_TITLE
} from "./utils/assessment";




// ======================================================
// COUNSELOR TRANSFER HELPERS
// ======================================================

function transferAccessDocumentId(
  ownerId,
  counselorId
) {

  return `${ownerId}_${counselorId}`;
}


function mergeRowsById(...lists) {

  const map = new Map();

  lists
    .flat()
    .forEach(
      row => {

        if (row?.id) {
          map.set(
            row.id,
            {
              ...(map.get(row.id) || {}),
              ...row
            }
          );
        }
      }
    );

  return Array.from(
    map.values()
  );
}


function appointmentHasStarted(row) {

  if (!row?.date || !row?.time) {
    return false;
  }

  const timeMap = {
    "8:00 AM": "08:00",
    "9:00 AM": "09:00",
    "10:00 AM": "10:00",
    "11:00 AM": "11:00",
    "1:00 PM": "13:00",
    "2:00 PM": "14:00",
    "3:00 PM": "15:00",
    "4:00 PM": "16:00"
  };

  const normalizedTime =
    timeMap[row.time] ||
    row.time;

  const date = new Date(
    `${row.date}T${normalizedTime}`
  );

  if (Number.isNaN(date.getTime())) {
    return false;
  }

  return Date.now() >= date.getTime();
}


function counselingScheduledAtDate(
  row
) {

  if (
    !row?.date ||
    !row?.time
  ) {

    return null;
  }


  const timeMap = {
    "8:00 AM": "08:00",
    "9:00 AM": "09:00",
    "10:00 AM": "10:00",
    "11:00 AM": "11:00",
    "1:00 PM": "13:00",
    "2:00 PM": "14:00",
    "3:00 PM": "15:00",
    "4:00 PM": "16:00"
  };


  const normalizedTime =
    timeMap[
      row.time
    ] ||
    row.time;


  const scheduledAt =
    new Date(
      `${row.date}T${normalizedTime}`
    );


  return Number.isNaN(
    scheduledAt.getTime()
  )
    ? null
    : scheduledAt;
}


// ======================================================
// DASHBOARD ACCESS
// Student / Teaching / Non-teaching users do not use Dashboard.
// Counselor and Super Admin keep Dashboard access.
// ======================================================

function DashboardRoute() {

  return <Dashboard />;
}


// ======================================================
// DASHBOARD
// ======================================================

function Dashboard() {

  const { user } =
    useAuth();


  const navigate =
    useNavigate();


  const isSuperAdmin =
    user.role === "super_admin";


  const isCounselor =
    user.role === "counselor";


  // The Firestore query returns only assessments belonging to the active
  // assigned counselor (or Super Admin). Do not filter by college here:
  // transferred students may belong to another college.
  const assessmentFilters =
    isSuperAdmin
      ? {}
      : isCounselor
        ? { assignedCounselorId: user.id }
      : {
          disabled:
            true
        };


  const consultationFilters =
    isSuperAdmin
      ? {}
      : isCounselor
        ? {
            department:
              user.department
          }
        : {
            disabled:
              true
          };


  const referralFilters =
    isSuperAdmin
      ? {}
      : isCounselor
        ? { assignedCounselorId: user.id }
        : { disabled: true };


  const assessments =
    useRows(
      "assessments",
      assessmentFilters
    );


  const consultations =
    useRows(
      "consultations",
      consultationFilters
    );


  // Counselor-specific consultation query used for the dashboard appointment total.
  // This follows the actual assigned counselor, so transferred appointments from
  // another college are still counted correctly.
  const assignedDashboardConsultations =
    useRows(
      "consultations",
      isCounselor
        ? {
            assignedCounselorId:
              user.id
          }
        : {
            disabled:
              true
          }
    );


  const referrals =
    useRows(
      "referrals",
      referralFilters
    );


  const userMonitoringRows =
    useRows(
      "assessmentUserViews",
      (
        isCounselor ||
        isSuperAdmin ||
        REFERRAL_USER_ROLE_VALUES.includes(user.role)
      )
        ? {
            disabled:
              true
          }
        : {
            ownerId:
              user.id
          }
    );


  const latestReviewedMonitoring =
    userMonitoringRows.find(
      row =>
        isCounselorReviewedAssessment(
          row
        )
    ) ||
    null;


  const pendingMonitoringCount =
    userMonitoringRows.filter(
      row =>
        !isCounselorReviewedAssessment(
          row
        )
    ).length;



  // Dashboard totals are independent of the dedicated Transfers page.
  const dashboardLoading = rowsAreLoading(
    assessments,
    consultations,
    referrals,
    ...(isCounselor ? [assignedDashboardConsultations] : [])
  );

  const dashboardError = firstRowsError(
    assessments,
    consultations,
    referrals,
    ...(isCounselor ? [assignedDashboardConsultations] : [])
  );

  if (
    (
      isCounselor ||
      isSuperAdmin
    ) &&
    dashboardLoading
  ) {

    return (
      <>
        <PageTitle
          title={
            isSuperAdmin
              ? "Super Admin Dashboard"
              : "Counselor Dashboard"
          }
          subtitle="Live case review and counseling operations"
        />

        <section className="panel">
          <Empty
            text="Loading dashboard data..."
          />
        </section>
      </>
    );
  }


  if (
    (
      isCounselor ||
      isSuperAdmin
    ) &&
    dashboardError
  ) {

    return (
      <>
        <PageTitle
          title={
            isSuperAdmin
              ? "Super Admin Dashboard"
              : "Counselor Dashboard"
          }
          subtitle="Live case review and counseling operations"
        />

        <div className="error-box">
          {dashboardError}
          <br />
          Dashboard totals are unavailable until the data loads successfully.
        </div>
      </>
    );
  }


  const ownAssessments =
    assessments;


  const ownConsultations =
    consultations;


  const departmentCases =
    assessments;


  if (
    [
      "counselor",
      "super_admin"
    ].includes(
      user.role
    )
  ) {

    // Count assigned appointments only, including accepted cross-college transfers.
    const appointmentRows = isSuperAdmin ? consultations : assignedDashboardConsultations;
    const pendingAssessmentCount = departmentCases.filter(row =>
      assessmentCaseStatusLabel(row.status) === "For review"
    ).length;
    const pendingRequestCount = appointmentRows.filter(row =>
      ["Pending approval", "For review"].includes(normalizeCounselingRequestStatus(row.status))
    ).length;
    const todaySessionCount = appointmentRows.filter(row =>
      row.date === todayDateKey() && counselingRequestIsScheduled(row.status)
    ).length;
    const openReferralCount = referrals.filter(row =>
      !["Completed"].includes(String(row.status || "Received"))
    ).length;

    // Dashboard overview: one latest assessment per student, not one row per attempt.
    // Use the stable account ID; never merge distinct students by display name.
    const latestAssessmentsByStudent = new Map();
    [...departmentCases]
      .sort((a, b) =>
        (recordDateObject(b.createdAt)?.getTime() || 0) -
        (recordDateObject(a.createdAt)?.getTime() || 0)
      )
      .forEach(row => {
        const studentKey = row.ownerId || `record:${row.id}`;
        if (!latestAssessmentsByStudent.has(studentKey)) {
          latestAssessmentsByStudent.set(studentKey, {
            ...row,
            assessmentCount: 0
          });
        }
        latestAssessmentsByStudent.get(studentKey).assessmentCount += 1;
      });
    const studentAssessmentSummaries = [...latestAssessmentsByStudent.values()];

    return (
      <>
        <PageTitle
          title={isSuperAdmin ? "Super Admin Dashboard" : "Counselor Dashboard"}
          subtitle="Work that needs attention across assessment, counseling, and referrals."
        />
        <div className="stat-grid counselor-dashboard-stat-grid">
          <Stat title="Assessments for review" value={pendingAssessmentCount} icon={<ClipboardList />} tone="primary" />
          <Stat title="Counseling requests pending" value={pendingRequestCount} icon={<MessageCircle />} tone="info" />
          <Stat title="Today's scheduled sessions" value={todaySessionCount} icon={<Calendar />} tone="info" />
          <Stat title="Open referrals" value={openReferralCount} icon={<UserPlus />} tone="primary" />
        </div>

        <section className="panel counselor-dashboard-priority-panel">
          <h2>Quick actions</h2>
          <p>Manage assessment reviews, counseling requests, appointments, and referrals.</p>
          <div className="action-grid counselor-dashboard-actions">
            <ActionLink href="/cases" title="Review assessment cases" text="Open assessments and complete pending reviews." icon={ClipboardList} />
            <ActionLink href="/counseling-requests" title="Manage counseling requests" text="Review requests and proposed reschedules." icon={MessageCircle} />
            <ActionLink href="/schedule" title="View counselor schedule" text="See today's sessions and upcoming appointments." icon={Calendar} />
            <ActionLink href="/referrals" title="Review referrals" text="Follow up received referrals and record status changes." icon={UserPlus} />
          </div>
        </section>

        <section className={`panel counselor-dashboard-overview-panel${isSuperAdmin ? " mt43-admin-overview" : ""}`}>
          <h2>Student Assessment Overview</h2>
          <p>One entry per student, showing their latest assessment. View all assessment attempts and answers in Assessment Cases.</p>
          {studentAssessmentSummaries.length === 0 ? (
            <Empty text="No student assessment records yet." />
          ) : (
            <div className="table-wrap counselor-dashboard-overview-table-wrap"
              role="region"
              aria-label="Student Assessment Overview"
              tabIndex={0}>
              <table role="table" className="counselor-dashboard-overview-table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th role="columnheader" scope="col">Student</th>
                    <th role="columnheader" scope="col">Program</th>
                    <th role="columnheader" scope="col">Latest assessment</th>
                    <th role="columnheader" scope="col">Assessments</th>
                    <th role="columnheader" scope="col">Status</th>
                    <th role="columnheader" scope="col">Action</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {studentAssessmentSummaries.map(row => (
                    <tr role="row" key={row.ownerId || row.id}>
                      <td role="cell" data-label="Student">{row.ownerName || "Student"}</td>
                      <td role="cell" data-label="Program">{counselorProgramLabel(row.program)}</td>
                      <td role="cell" data-label="Latest assessment"><span className="dashboard-date-text">{formatRecordDateTime(row.createdAt)}</span></td>
                      <td role="cell" data-label="Assessments">{isSuperAdmin ? <span className="mt43-overview-count">{row.assessmentCount}</span> : row.assessmentCount}</td>
                      <td role="cell" data-label="Status"><span className="assessment-case-status-pill">{assessmentCaseStatusDisplayLabel(row.status)}</span></td>
                      <td role="cell" data-label="Action">
                        {row.ownerId ? (
                          <button
                            type="button"
                            className="text-button dashboard-link-button"
                            onClick={() => navigate("/cases", {
                              state: { assessmentOwnerId: row.ownerId, returnToDashboard: true }
                            })}
                          >
                            View Assessments
                          </button>
                        ) : (
                          <span>Assessments unavailable</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );

  }


  // Teaching / Non-teaching users are referral staff, not assessment or
  // counseling-request clients. Keep their Home focused on referral work.
  if (REFERRAL_USER_ROLE_VALUES.includes(user.role)) {
    return (
      <>
        <PageTitle
          title={`Welcome, ${user.name}`}
          subtitle="Submit and track guidance referrals."
        />
        <section className="panel">
          <h2>Guidance Referral Services</h2>
          <p>
            Teaching and Non-teaching accounts can submit and follow up
            referrals. Psychological assessments and counseling requests
            are available to Student accounts only.
          </p>
          <div className="action-grid">
            <ActionLink
              href="/referrals"
              title="Referrals"
              text="Submit a guidance referral or check its status."
              icon={UserPlus}
            />
            <ActionLink
              href="/notifications"
              title="Notifications"
              text="See referral updates from the assigned counselor."
              icon={Bell}
            />
            <ActionLink
              href="/history"
              title="History"
              text="Review your existing MindTrack activity."
              icon={Clock3}
            />
            <ActionLink
              href="/feedback"
              title="Ratings & Feedback"
              text="Share your feedback on MindTrack."
              icon={Star}
            />
            <ActionLink
              href="/profile"
              title="Profile"
              text="View and update your personal contact information."
              icon={User}
            />
          </div>
        </section>
      </>
    );
  }

  return (

    <>

      <PageTitle

        title={
          `Welcome, ${user.name}`
        }

        subtitle="Access your MindTrack services and personal wellness tools."

      />


      <section
        className={
          `panel home-monitoring-summary-panel ${
            assessmentPriorityOutlineClassName(
              latestReviewedMonitoring?.priority
            )
          }`
        }
      >

        <div className="home-monitoring-summary-heading">

          <div>

            <span className="home-monitoring-kicker">
              Assessment Results
            </span>

            <h2>
              Your Results Summary
            </h2>

            <p>
              This shows counselor-reviewed assessment results only.
              Detailed psychological assessment scores and answers stay private.
            </p>

          </div>


          <Activity
            size={30}
            aria-hidden="true"
          />

        </div>


        {userMonitoringRows.loading

          ? (

            <div className="home-monitoring-empty">
              Loading your assessment results...
            </div>

          )

          : userMonitoringRows.error

            ? (

              <div className="home-monitoring-empty">
                Your assessment results are temporarily unavailable. You can
                still open the Monitoring Results page from the menu.
              </div>

            )

            : latestReviewedMonitoring

              ? (

                <div className="home-monitoring-summary-content">

                  <div className="home-monitoring-summary-main">

                    <div>

                      <span>
                        Latest Assessment Severity
                      </span>

                      <strong>
                        {
                          latestReviewedMonitoring.priority ||
                          "Not available"
                        }
                      </strong>

                    </div>


                    <span
                      className={
                        priorityClassName(
                          latestReviewedMonitoring.priority
                        )
                      }
                    >
                      {
                        latestReviewedMonitoring.priority ||
                        "No severity"
                      }
                    </span>

                  </div>


                  <div className="home-monitoring-summary-grid">

                    <div>

                      <span>
                        Review Status
                      </span>

                      <strong>
                        {
                          assessmentCaseStatusDisplayLabel(
                            latestReviewedMonitoring.status
                          )
                        }
                      </strong>

                    </div>


                    <div>

                      <span>
                        Reviewed By
                      </span>

                      <strong>
                        {
                          latestReviewedMonitoring.reviewedByName ||
                          "Guidance Counselor"
                        }
                      </strong>

                    </div>


                    <div>

                      <span>
                        Latest Reviewed Assessment
                      </span>

                      <strong>
                        {
                          formatRecordDateTime(
                            latestReviewedMonitoring.createdAt
                          )
                        }
                      </strong>

                    </div>

                  </div>


                  {latestReviewedMonitoring.recommendation && (

                    <div className="home-monitoring-recommendation">

                      <span>
                        Counselor Recommendation
                      </span>

                      <p>
                        {
                          latestReviewedMonitoring.recommendation
                        }
                      </p>

                    </div>

                  )}


                  {pendingMonitoringCount >
                    0 && (

                    <div className="home-monitoring-pending-note">
                      {
                        pendingMonitoringCount
                      }
                      {" "}
                      assessment
                      {
                        pendingMonitoringCount ===
                          1
                          ? ""
                          : "s"
                      }
                      {" "}
                      still waiting for counselor review.
                    </div>

                  )}


                  <button
                    type="button"
                    className="primary-button home-monitoring-button"
                    onClick={
                      () =>
                        navigate(
                          "/results"
                        )
                    }
                  >
                    View Monitoring Results
                  </button>

                </div>

              )

              : (

                <div className="home-monitoring-empty">

                  <strong>
                    No counselor-reviewed assessment result yet.
                  </strong>

                  <p>
                    {
                      pendingMonitoringCount >
                        0
                        ? "Your assessment has been submitted and is waiting for counselor review."
                        : "Complete a psychological assessment to begin your MindTrack results history."
                    }
                  </p>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={
                      () =>
                        navigate(
                          pendingMonitoringCount >
                            0
                            ? "/results"
                            : "/assessment"
                        )
                    }
                  >
                    {
                      pendingMonitoringCount >
                        0
                        ? "Open Monitoring Results"
                        : "Take an assessment"
                    }
                  </button>

                </div>

              )
        }

      </section>


      <section className="panel">

        <h2>
          Quick Actions
        </h2>


        <div className="action-grid">

          <ActionLink
            href="/assessment"
            title="Assessment"
            text="Complete your guided psychological screening."
            icon={ClipboardList}
          />


          <ActionLink
            href="/consultations"
            title="Counseling"
            text="Request counseling and manage your submitted requests."
            icon={MessageCircle}
          />


          {REFERRAL_USER_ROLE_VALUES.includes(
            user.role
          ) && (

            <ActionLink
              href="/referrals"
              title="Referrals"
              text="Refer a student or employee who may benefit from guidance support."
              icon={UserPlus}
            />

          )}


          <ActionLink
            href="/history"
            title="History"
            text="View your previous assessments and MindTrack activity."
            icon={Clock3}
          />


          <ActionLink
            href="/feedback"
            title="Ratings & Feedback"
            text="Rate your MindTrack experience and submit feedback."
            icon={Star}
          />


          <ActionLink
            href="/profile"
            title="Profile"
            text="View and update your personal contact information."
            icon={User}
          />

        </div>

      </section>

    </>

  );
}


// ======================================================
// ASSESSMENT
// ======================================================

function Assessment() {

  // Required by the Open Monitoring Results button after assessment submission.
  const navigate = useNavigate();

  const { user } =
    useAuth();


  // Restore answers and the current section from Firebase, with a
  // short-lived same-tab cache for immediate refresh recovery.
  const {
    answers,
    setAnswers,
    phq9Difficulty,
    setPhq9Difficulty,
    notes,
    setNotes,
    assessmentPageIndex,
    setAssessmentPageIndex,
    draftLoading,
    draftSyncStatus,
    draftError,
    flushDraft,
    clearDraft
  } = useAssessmentDraft(user.id);


  const [saved, setSaved] =
    useState(null);


  const assessmentLocks =
    useDocumentRow(
      "assessmentLocks",
      user.id
    );


  const assessmentLock =
    assessmentLocks[0] ||
    null;


  const cooldownNextEligibleAt = (() => {
    if (!assessmentLock) return null;
    const next = assessmentNextEligibleMillis(assessmentLock);
    return Number.isFinite(next) ? new Date(next) : null;
  })();


  const assessmentCooldownActive =
    Boolean(
      assessmentLock &&
      assessmentLock.earlyReassessmentAllowed !== true &&
      ["Cooldown", "Concluded", "Completed"].includes(assessmentLock.status) &&
      (!cooldownNextEligibleAt || Date.now() < cooldownNextEligibleAt.getTime())
    );


  const activeAssessment =
    Boolean(
      assessmentLock &&
      ![
        "Eligible",
        "Concluded",
        "Completed",
        "Cooldown",
        "Counseling is recommended",
        "Counseling is optional",
        "Counseling can be availed voluntarily"
      ].includes(
        assessmentLock.status
      )
    );


  const assessmentEligibilityLoading =
    rowsAreLoading(
      assessmentLocks
    );


  const assessmentEligibilityError =
    firstRowsError(
      assessmentLocks
    );


  const assessmentLockMissing =
    !assessmentEligibilityLoading &&
    !assessmentEligibilityError &&
    !assessmentLock;


  // An unfinished assessment or the one-month post-assessment cooldown blocks a new one.
  const assessmentBlocked =
    Boolean(
      assessmentLockMissing ||
      activeAssessment ||
      assessmentCooldownActive
    );


  const answeredQuestionCount =
    scoredQuestionIds.filter(
      questionId =>
        answers[
          questionId
        ] !== undefined
    ).length;


  const totalQuestionCount =
    scoredQuestionIds.length;


  const assessmentProgress =
    totalQuestionCount
      ? Math.round(
          (
            answeredQuestionCount /
            totalQuestionCount
          ) * 100
        )
      : 0;


  function answerQuestion(
    questionId,
    value
  ) {

    setAnswers(
      current => ({
        ...current,
        [questionId]:
          value
      })
    );
  }


  const assessmentPages = [
    {
      code:
        "WHO-5",

      title:
        WHO5_TITLE,

      description:
        "Think about the last two weeks. For each statement, choose the answer that is closest to how often you felt that way.",

      questions:
        who5Questions,

      choices:
        who5Choices
    },

    {
      code:
        "PHQ-9",

      title:
        PHQ9_TITLE,

      description:
        "Think about the last 2 weeks. For each problem below, choose how often it bothered you.",

      questions:
        phq9Questions,

      choices:
        phq9Choices
    },

    {
      code:
        "GAD-7",

      title:
        GAD7_TITLE,

      description:
        "Think about the last 2 weeks. For each problem below, choose how often it bothered you.",

      questions:
        gad7Questions,

      choices:
        gad7Choices
    },

    {
      code:
        "DASS-21",

      title:
        DASS21_TITLE,

      description:
        "Think about the past week. Read each statement and choose the answer that best shows how much it applied to you.",

      questions:
        dass21Questions,

      choices:
        dass21Choices
    },

    {
      code:
        "Review",

      title:
        "Review and Submit",

      description:
        "Review the completion of all four screening tools, add optional notes if needed, then submit your psychological assessment.",

      questions:
        null,

      choices:
        null
    }
  ];


  const assessmentPageCount =
    assessmentPages.length;


  const currentAssessmentPage =
    assessmentPages[
      assessmentPageIndex
    ];


  function assessmentPageAnsweredCount(
    questions
  ) {

    if (
      !Array.isArray(
        questions
      )
    ) {

      return 0;
    }


    return questions.filter(
      question =>
        answers[
          question.id
        ] !== undefined
    ).length;
  }


  function assessmentPageComplete(
    questions
  ) {

    return Boolean(
      Array.isArray(
        questions
      ) &&
      questions.length > 0 &&
      assessmentPageAnsweredCount(
        questions
      ) ===
        questions.length
    );
  }


  function moveAssessmentPage(
    nextPageIndex
  ) {

    const safePageIndex =
      Math.min(
        assessmentPageCount - 1,
        Math.max(
          0,
          nextPageIndex
        )
      );


    setAssessmentPageIndex(
      safePageIndex
    );

    // The scroll is performed after React renders the next section.
    // The old window.scrollTo() ran before the section was mounted.
    void flushDraft().catch((error) => {
      console.warn("Assessment draft could not sync yet:", error);
    });
  }


  // Scroll the newly rendered section into view (including the first
  // question), leaving room for MindTrack's sticky progress/header.
  useEffect(() => {
    if (draftLoading || assessmentBlocked) return undefined;

    const frame = window.requestAnimationFrame(() => {
      const section = document.querySelector(".assessment-page-card");
      if (!section) return;

      const progress = document.querySelector(".assessment-sticky-progress");
      const progressHeight = progress?.getBoundingClientRect().height || 0;
      const stickyTop = window.matchMedia("(max-width: 620px)").matches
        ? 62
        : 72;
      section.style.scrollMarginTop = `${progressHeight + stickyTop + 18}px`;
      section.scrollIntoView({ block: "start", behavior: "instant" });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [assessmentPageIndex, draftLoading, assessmentBlocked]);


  function goToPreviousAssessmentPage() {

    moveAssessmentPage(
      assessmentPageIndex - 1
    );
  }


  function goToNextAssessmentPage() {

    if (
      !currentAssessmentPage
        ?.questions
    ) {

      return;
    }


    if (
      !assessmentPageComplete(
        currentAssessmentPage.questions
      )
    ) {

      const answered =
        assessmentPageAnsweredCount(
          currentAssessmentPage.questions
        );


      alert(
        `Please answer all questions in ${currentAssessmentPage.code} before continuing. ${answered} of ${currentAssessmentPage.questions.length} answered.`
      );

      return;
    }


    if (
      currentAssessmentPage.code ===
        "PHQ-9"
    ) {

      const phqHasProblems =
        phq9Questions.some(
          question =>
            Number(
              answers[
                question.id
              ] ?? 0
            ) > 0
        );


      if (
        phqHasProblems &&
        !phq9Difficulty
      ) {

        alert(
          "Please answer the PHQ-9 difficulty question before continuing."
        );

        return;
      }
    }


    moveAssessmentPage(
      assessmentPageIndex + 1
    );
  }


  function phqDifficultyDisplay(
    option
  ) {

    const simpleMeanings = {

      "Not difficult at all":
        "I can still do my usual activities normally",

      "Somewhat difficult":
        "Some usual activities are harder",

      "Very difficult":
        "Many usual activities are hard",

      "Extremely difficult":
        "My usual activities are very hard to do"

    };


    return simpleMeanings[
      option
    ]
      ? `${option} — ${simpleMeanings[option]}`
      : option;
  }


  function renderInstrumentQuestions(
    questionsList,
    choicesList
  ) {

    return questionsList.map(
      (question, index) => (

        <div
          className="question"
          key={
            question.id
          }
        >

          <strong>

            {index + 1}.
            {" "}
            {question.text}

          </strong>


          <div
            className={
              choicesList.length >= 4
                ? "choice-row assessment-choice-row-wide"
                : "choice-row"
            }
          >

            {choicesList.map(
              choice => (

                <label

                  key={
                    `${question.id}-${choice.value}`
                  }

                  className={
                    answers[
                      question.id
                    ] ===
                    choice.value

                      ? "choice selected"

                      : "choice"
                  }

                >

                  <input

                    type="radio"

                    name={
                      question.id
                    }

                    value={
                      choice.value
                    }

                    checked={
                      answers[
                        question.id
                      ] ===
                      choice.value
                    }

                    onChange={
                      () =>
                        answerQuestion(
                          question.id,
                          choice.value
                        )
                    }

                  />

                  <span className="assessment-choice-text">

                    <span className="assessment-choice-label">
                      {choice.label}
                    </span>


                    {choice.helper && (

                      <small className="assessment-choice-helper">
                        {choice.helper}
                      </small>

                    )}

                  </span>

                </label>

              )
            )}

          </div>

        </div>

      )
    );
  }


  async function submit(e) {

    e.preventDefault();


    if (assessmentBlocked) {

      alert(
        activeAssessment
          ? "You already have an active psychological assessment. A new assessment can only be taken after the current assessment is concluded."
          : "Your assessment eligibility record is not ready. Please contact the Guidance Office or Super Admin."
      );

      return;
    }


    const answeredScoredQuestions =
      scoredQuestionIds.filter(
        questionId =>
          answers[
            questionId
          ] !== undefined
      ).length;


    if (
      answeredScoredQuestions !==
      scoredQuestionIds.length
    ) {

      alert(
        "Please answer every WHO-5, PHQ-9, GAD-7, and DASS-21 question."
      );

      return;
    }


    const phqHasProblems =
      phq9Questions.some(
        question =>
          Number(
            answers[
              question.id
            ] ?? 0
          ) > 0
      );


    if (
      phqHasProblems &&
      !phq9Difficulty
    ) {

      alert(
        "Please answer the PHQ-9 difficulty question."
      );

      return;
    }


    const result =
      calculateAssessment(
        answers,
        phq9Difficulty
      );


    const record = {

      ownerId:
        user.id,

      ownerName:
        user.name,

      role:
        user.role,

      department:
        user.department,

      program:
        user.program || "",

      assessmentVersion:
        "WHO5-PHQ9-GAD7-DASS21-SUBSCALES-2026-09",

      instrumentTitles: [
        WHO5_TITLE,
        PHQ9_TITLE,
        GAD7_TITLE,
        DASS21_TITLE
      ],

      answers,

      phq9Difficulty:
        phq9Difficulty ||
        "Not applicable",

      notes,

      ...result,

      status:
        "For review"

    };


    try {

      // Wait for any pending autosave before submitting the final result.
      // The assessment submission service remains authoritative even if draft sync fails.
      try {
        await flushDraft();
      } catch (draftSaveError) {
        console.warn("Draft sync failed before submission:", draftSaveError);
      }

      const assessmentId =
        await submitAssessment(record);


      console.log(
        "MindTrack assessment created:",
        assessmentId
      );

      // The database trigger also clears the cloud draft atomically.
      // Clear the browser cache and any outstanding save queue here.
      try {
        await clearDraft();
      } catch (draftClearError) {
        console.warn("Could not finish draft cleanup:", draftClearError);
      }

      setSaved({

        assessmentId,

        priority:
          result.priority,

        recommendation:
          result.recommendation,

        safetyFlag:
          result.safetyFlag

      });


    } catch (
      assessmentError
    ) {

      console.error(
        "Psychological assessment submission error:",
        assessmentError
      );


      alert(
        assessmentError?.message ||
        "Unable to submit the psychological assessment."
      );
    }

  }


  if (saved) {

    return (

      <div className="result-card standardized-result-card">

        <CheckCircle2
          size={58}
        />


        <h1>
          Psychological assessment submitted
        </h1>


        <section className="notice assessment-submission-next-steps" aria-label="What happens after submission">
          <strong>What happens next?</strong>
          <ol>
            <li>Your answers have been submitted for your assigned Guidance Counselor to review.</li>
            <li>Results may show "Awaiting counselor review" until that review is completed. Detailed scores remain counselor-only.</li>
            <li>Once reviewed, open Monitoring Results to see your reviewed severity and any counselor recommendation. A severity trend needs at least two reviewed assessments.</li>
          </ol>
          <button type="button" className="secondary-button" onClick={() => navigate("/results")}>Open Monitoring Results</button>
        </section>

        <section className="mt36-assessment-reminder" aria-labelledby="mt36-assessment-reminder-title">
          <AlertTriangle size={22} aria-hidden="true" />
          <div>
            <strong id="mt36-assessment-reminder-title">Reminder</strong>
            <p>Your results are for self-assessment and informational purposes only. This tool does not provide a diagnosis or replace professional advice. If you have any concerns, please consult a qualified healthcare professional.</p>
          </div>
        </section>

        {saved.safetyFlag && (

          <div className="critical-notice">

            Your PHQ-9 response indicates that a counselor should
            review the safety-related item promptly. If you are in
            immediate danger or may act on thoughts of self-harm,
            contact local emergency services or a trusted person nearby.

          </div>

        )}

      </div>

    );

  }


  if (
    assessmentEligibilityLoading
  ) {

    return (
      <>
        <PageTitle
          title="Psychological Assessment"
          subtitle="Checking whether a new psychological assessment is currently available."
        />

        <section className="panel">
          <Empty
            text="Checking assessment eligibility..."
          />
        </section>
      </>
    );
  }


  if (
    assessmentEligibilityError
  ) {

    return (
      <>
        <PageTitle
          title="Psychological Assessment"
          subtitle="Psychological assessment availability could not be checked."
        />

        <div className="error-box">
          {assessmentEligibilityError}
        </div>
      </>
    );
  }


  if (assessmentBlocked) {

    const blockedStatus =
      assessmentCooldownActive
        ? "one-month cooldown"
        : activeAssessment
          ? (assessmentLock?.status || "Active assessment")
          : "Eligibility unavailable";


    return (
      <>
        <PageTitle
          title="Psychological Assessment"
          subtitle="MindTrack limits repeated assessments to prevent duplicate or spam submissions."
        />

        <section
          className="panel"
          style={{
            width: "100%",
            maxWidth: "950px",
            boxSizing: "border-box",
            marginLeft: "auto",
            marginRight: "auto"
          }}
        >

          <h2>
            New assessment temporarily unavailable
          </h2>


          <p>
            Current status:
            {" "}
            <strong>
              {blockedStatus}
            </strong>
          </p>


          {activeAssessment && (

            <div className="notice">

              You already have a psychological assessment that is still active.
              A new assessment cannot be started while the current assessment is
              waiting for review, approved, recommended for counseling/follow-up,
              or otherwise not yet terminated.

            </div>

          )}


          {assessmentCooldownActive && (
            <div className="notice assessment-cooldown-notice">
              <strong>Assessment cooldown is active.</strong>
              <p>
                To reduce repeated or scripted submissions, MindTrack allows a new psychological assessment one calendar month after the previous assessment is concluded.
              </p>
              {cooldownNextEligibleAt && (
                <p>
                  Next eligible assessment: <strong>{cooldownNextEligibleAt.toLocaleString("en-PH", { dateStyle: "long", timeStyle: "short" })}</strong>
                </p>
              )}
            </div>
          )}


          {assessmentLockMissing && (

            <div className="error-box">

              Your assessment eligibility record has not been initialized yet.
              Ask the Super Admin to run the assessment-lock migration before
              taking a new assessment.

            </div>

          )}

        </section>
      </>
    );
  }


  if (draftLoading) {
    return (
      <>
        <PageTitle
          title="Psychological Assessment"
          subtitle="Restoring your saved answers and assessment section."
        />
        <section className="panel assessment-page-shell">
          <Empty text="Loading your saved assessment draft..." />
        </section>
      </>
    );
  }


  return (

    <>

      <PageTitle

        title="Psychological Assessment"

        subtitle="Complete the screening tools one section at a time. Only one assessment section is shown per page to keep the process clear and easy to follow."

      />


      <div className="assessment-confidentiality-note assessment-page-shell">

        <Shield size={22} aria-hidden="true" />

        <div>
          <strong>Confidentiality Assurance</strong>

          <p>
            Your psychological assessment answers will be kept confidential.
            Your item-level answers are shown only to your assigned Guidance
            Counselor for assessment review and counseling support.
          </p>
        </div>

      </div>


      <section
        className="assessment-simple-guide assessment-page-shell mt31-assessment-disclaimer"
        aria-labelledby="mt31-assessment-disclaimer-title"
      >
        <AlertTriangle size={22} aria-hidden="true" />
        <div>
          <strong id="mt31-assessment-disclaimer-title">Disclaimer</strong>
          <p>
            This assessment is for self-assessment and informational purposes only and does not
            constitute medical advice, diagnosis, or treatment. It is not intended for self-diagnosis.
          </p>
        </div>
      </section>


      <section
        className="panel assessment-sticky-progress assessment-page-shell"
        aria-label="Assessment progress"
      >

        <div className="assessment-page-progress-heading">

          <div>

            <strong>
              Assessment Progress
            </strong>

            <small>
              {answeredQuestionCount}
              {" "}
              of
              {" "}
              {totalQuestionCount}
              {" "}
              questions answered
            </small>
            <small className="assessment-draft-status" role="status">
              {draftSyncStatus === "saving"
                ? "Saving answers..."
                : draftSyncStatus === "saved"
                  ? "Answers saved"
                  : draftSyncStatus === "error"
                    ? "Saved in this tab; cloud sync unavailable"
                    : "Autosave enabled"}
            </small>

          </div>


          <div className="assessment-page-progress-meta">

            <span>
              Section
              {" "}
              {assessmentPageIndex + 1}
              {" "}
              of
              {" "}
              {assessmentPageCount}
            </span>

            <strong>
              {assessmentProgress}%
            </strong>

          </div>

        </div>


        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={assessmentProgress}
          aria-label="Overall psychological assessment completion"
          className="assessment-page-progress-track"
        >

          <div
            className="assessment-page-progress-fill"
            style={{
              width:
                `${Math.min(
                  100,
                  Math.max(
                    0,
                    assessmentProgress
                  )
                )}%`
            }}
          />

        </div>


        <div
          className="assessment-page-stepper"
          aria-label="Psychological assessment sections"
        >

          {assessmentPages.map(
            (
              page,
              index
            ) => {

              const isCurrent =
                index ===
                assessmentPageIndex;


              const isReview =
                page.code ===
                "Review";


              const isComplete =
                isReview
                  ? assessmentProgress ===
                    100
                  : assessmentPageComplete(
                      page.questions
                    );


              return (

                <div
                  key={
                    page.code
                  }
                  className={
                    [
                      "assessment-page-step",

                      isCurrent
                        ? "current"
                        : "",

                      isComplete
                        ? "complete"
                        : ""
                    ]
                      .filter(Boolean)
                      .join(" ")
                  }
                  aria-current={
                    isCurrent
                      ? "step"
                      : undefined
                  }
                >

                  <span className="assessment-page-step-number">
                    {
                      isComplete &&
                      !isCurrent
                        ? "✓"
                        : index + 1
                    }
                  </span>

                  <span className="assessment-page-step-label">
                    {page.code}
                  </span>

                </div>

              );
            }
          )}

        </div>

      </section>


      {draftError && (
        <div className="notice assessment-page-shell" role="alert">
          Cloud autosave is temporarily unavailable. Your answers are kept
          in this browser tab while you remain signed in. Please check your
          connection or MindTrack server setup before closing the tab.
        </div>
      )}

      <form
        className="assessment-form standardized-assessment-form assessment-page-shell assessment-paged-form"
        onSubmit={submit}
      >

        <div
          className="assessment-page-indicator"
          aria-live="polite"
        >

          <span>
            Section
            {" "}
            {assessmentPageIndex + 1}
            {" "}
            of
            {" "}
            {assessmentPageCount}
          </span>

          <strong>
            {currentAssessmentPage.code}
          </strong>

        </div>


        {assessmentPageIndex === 0 && (

          <section className="panel assessment-instrument-card assessment-page-card">

            <div className="assessment-instrument-heading">

              <div>

                <span className="assessment-instrument-code">
                  WHO-5
                </span>

                <h2>
                  {WHO5_TITLE}
                </h2>

              </div>

            </div>


            <p className="assessment-instructions">
              {assessmentPages[0].description}
            </p>


            {
              renderInstrumentQuestions(
                who5Questions,
                who5Choices
              )
            }


            <div className="assessment-source-note">

              Source: World Health Organization. The World Health
              Organization-Five Well-Being Index (WHO-5), 2024.
              License: CC BY-NC-SA 3.0 IGO.

              <br />
              <br />

              MindTrack keeps the detailed result for authorized
              counselor review rather than displaying the score here.

            </div>


            <div className="assessment-page-actions assessment-page-actions-end">

              <button
                type="button"
                className="primary-button"
                onClick={
                  goToNextAssessmentPage
                }
              >
                Next: PHQ-9
              </button>

            </div>

          </section>

        )}


        {assessmentPageIndex === 1 && (

          <section className="panel assessment-instrument-card assessment-page-card">

            <div className="assessment-instrument-heading">

              <div>

                <span className="assessment-instrument-code">
                  PHQ-9
                </span>

                <h2>
                  {PHQ9_TITLE}
                </h2>

              </div>

            </div>


            <p className="assessment-instructions">
              {assessmentPages[1].description}
            </p>


            {
              renderInstrumentQuestions(
                phq9Questions,
                phq9Choices
              )
            }


            <label className="assessment-difficulty-field">

              If you checked any problems, how difficult have these
              problems made it for you to do your work, take care of
              things at home, or get along with other people?

              <small className="assessment-field-helper">
                Choose the answer that best describes how much the problems
                affected your usual daily activities.
              </small>

              <select

                value={
                  phq9Difficulty
                }

                onChange={
                  event =>
                    setPhq9Difficulty(
                      event.target.value
                    )
                }

              >

                <option value="">
                  Choose an answer
                </option>


                {phq9DifficultyChoices.map(
                  option => (

                    <option
                      key={option}
                      value={option}
                    >
                      {
                        phqDifficultyDisplay(
                          option
                        )
                      }
                    </option>

                  )
                )}

              </select>

            </label>


            <div className="assessment-source-note">

              The PHQ-9 response set and functional difficulty response
              are recorded for authorized counselor review.

              <br />
              <br />

              Individual scoring details are intentionally not displayed
              while the user is completing the assessment.

            </div>


            <div className="assessment-page-actions">

              <button
                type="button"
                className="secondary-button"
                onClick={
                  goToPreviousAssessmentPage
                }
              >
                Previous
              </button>


              <button
                type="button"
                className="primary-button"
                onClick={
                  goToNextAssessmentPage
                }
              >
                Next: GAD-7
              </button>

            </div>

          </section>

        )}


        {assessmentPageIndex === 2 && (

          <section className="panel assessment-instrument-card assessment-page-card">

            <div className="assessment-instrument-heading">

              <div>

                <span className="assessment-instrument-code">
                  GAD-7
                </span>

                <h2>
                  {GAD7_TITLE}
                </h2>

              </div>

            </div>


            <p className="assessment-instructions">
              {assessmentPages[2].description}
            </p>


            {
              renderInstrumentQuestions(
                gad7Questions,
                gad7Choices
              )
            }


            <div className="assessment-source-note">

              The GAD-7 responses are recorded for authorized
              counselor review.

              <br />
              <br />

              Individual scoring details are intentionally not displayed
              while the user is completing the assessment.

            </div>


            <div className="assessment-page-actions">

              <button
                type="button"
                className="secondary-button"
                onClick={
                  goToPreviousAssessmentPage
                }
              >
                Previous
              </button>


              <button
                type="button"
                className="primary-button"
                onClick={
                  goToNextAssessmentPage
                }
              >
                Next: DASS-21
              </button>

            </div>

          </section>

        )}


        {assessmentPageIndex === 3 && (

          <section className="panel assessment-instrument-card assessment-page-card">

            <div className="assessment-instrument-heading">

              <div>

                <span className="assessment-instrument-code">
                  DASS-21
                </span>

                <h2>
                  {DASS21_TITLE}
                </h2>

              </div>

            </div>


            <p className="assessment-instructions">
              {assessmentPages[3].description}
            </p>


            {
              renderInstrumentQuestions(
                dass21Questions,
                dass21Choices
              )
            }


            <div className="assessment-source-note">

              DASS-21 covers depression, anxiety, and stress response areas.
              MindTrack records the responses for authorized counselor review.

              <br />
              <br />

              Individual scoring details are intentionally not displayed
              while the user is completing the assessment.

            </div>


            <div className="assessment-page-actions">

              <button
                type="button"
                className="secondary-button"
                onClick={
                  goToPreviousAssessmentPage
                }
              >
                Previous
              </button>


              <button
                type="button"
                className="primary-button"
                onClick={
                  goToNextAssessmentPage
                }
              >
                Review answers
              </button>

            </div>

          </section>

        )}


        {assessmentPageIndex === 4 && (

          <section className="panel assessment-final-section assessment-page-card">

            <div className="assessment-instrument-heading">

              <div>

                <span className="assessment-instrument-code">
                  Review
                </span>

                <h2>
                  Review and Submit
                </h2>

              </div>

            </div>


            <p className="assessment-instructions">
              Check that all four assessment sections are complete before
              submitting. Individual scores remain hidden from this page.
            </p>


            <div className="assessment-page-review-grid">

              {assessmentPages
                .slice(
                  0,
                  4
                )
                .map(
                  (
                    page,
                    index
                  ) => {

                    const answered =
                      assessmentPageAnsweredCount(
                        page.questions
                      );


                    const complete =
                      assessmentPageComplete(
                        page.questions
                      );


                    return (

                      <button
                        key={
                          page.code
                        }
                        type="button"
                        className={
                          complete
                            ? "assessment-page-review-item complete"
                            : "assessment-page-review-item"
                        }
                        onClick={
                          () =>
                            moveAssessmentPage(
                              index
                            )
                        }
                      >

                        <span>
                          {page.code}
                        </span>

                        <strong>
                          {answered}
                          /
                          {page.questions.length}
                          {" "}
                          answered
                        </strong>

                        <small>
                          {
                            complete
                              ? "Complete"
                              : "Needs attention"
                          }
                        </small>

                      </button>

                    );
                  }
                )
              }

            </div>


            <label>

              Additional notes
              {" "}

              <span className="optional-text">
                (Optional)
              </span>


              <textarea

                value={notes}

                onChange={
                  e =>
                    setNotes(
                      e.target.value
                    )
                }

                rows="4"

                placeholder="Share information that may help the counselor understand your concern."

              />

            </label>


            <div className="notice">

              Please review your answers before submitting.
              MindTrack uses these tools for screening and counseling support only. Results are not a diagnosis.

            </div>


            <div className="assessment-page-actions">

              <button
                type="button"
                className="secondary-button"
                onClick={
                  goToPreviousAssessmentPage
                }
              >
                Previous
              </button>


              <button
                type="submit"
                className="primary-button"
                disabled={
                  assessmentProgress !==
                  100
                }
              >
                Submit psychological assessment
              </button>

            </div>

          </section>

        )}


      </form>

    </>

  );


}


// ======================================================
// COUNSELING DATE AND TIME AVAILABILITY
// ======================================================

const COUNSELING_TIME_SLOTS = [
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM"
];


function counselingSlotDocumentId(
  counselorId,
  date,
  time
) {

  return [
    String(
      counselorId || ""
    ).trim(),

    String(
      date || ""
    ).trim(),

    String(
      time || ""
    ).trim()
  ].join("__");
}


function activeCounselingSlotState(
  value
) {

  return [
    "held",
    "booked"
  ].includes(
    String(
      value || ""
    ).trim()
  );
}


const TERMINAL_COUNSELING_REQUEST_STATUSES = [
  "Terminated",
  "Cancelled",

  // Legacy values are still recognized during migration.
  "Concluded",
  "Canceled"
];


function normalizeCounselingRequestStatus(
  status
) {

  const value =
    String(
      status ||
      ""
    ).trim();


  if (
    value ===
    "Schedule for counseling"
  ) {

    return "Scheduled for counseling";
  }


  if (
    value ===
    "Follow up is recommended"
  ) {

    return "Follow up Counseling is recommended";
  }


  if (
    value ===
    "Concluded"
  ) {

    return "Terminated";
  }


  return value;
}


function counselingRequestIsScheduled(
  status
) {

  return [
    "Scheduled for counseling",
    "Rescheduled"
  ].includes(
    normalizeCounselingRequestStatus(
      status
    )
  );
}


function counselingRequestCreatesSession(
  status
) {

  return [
    "Scheduled for counseling",
    "Rescheduled",
    "Terminated"
  ].includes(
    normalizeCounselingRequestStatus(
      status
    )
  );
}


function counselingRequestHiddenFromRequestList(
  status
) {

  return [
    "Scheduled for counseling",
    "Rescheduled",
    "Terminated"
  ].includes(
    normalizeCounselingRequestStatus(
      status
    )
  );
}


function counselingRequestIsTerminal(
  status
) {

  return TERMINAL_COUNSELING_REQUEST_STATUSES.includes(
    normalizeCounselingRequestStatus(
      status
    )
  );
}


function counselingRequestIsActive(
  status
) {

  return !counselingRequestIsTerminal(
    status
  );
}


function counselingRequestStatusIsLocked(
  row,
  currentUser
) {

  return Boolean(
    currentUser?.role ===
      "counselor" &&
    normalizeCounselingRequestStatus(
      row?.status
    ) ===
      "Terminated"
  );
}


function superAdminDeleteConfirmed(
  recordLabel,
  ownerName
) {

  const confirmation =
    window.prompt(
      `Permanent Super Admin cleanup\n\nThis will permanently remove the selected ${recordLabel} and related test/erroneous records.\n\nUser: ${ownerName || "Unknown user"}\n\nType DELETE to continue.`
    );


  return confirmation ===
    "DELETE";
}


function recordTimestampMillis(
  value
) {

  if (!value) {
    return 0;
  }


  if (
    typeof value.toMillis ===
    "function"
  ) {

    return value.toMillis();
  }


  if (
    typeof value.seconds ===
    "number"
  ) {

    return value.seconds *
      1000;
  }


  const parsed =
    new Date(
      value
    ).getTime();


  return Number.isNaN(
    parsed
  )
    ? 0
    : parsed;
}


function newestRecordFirst(
  a,
  b
) {

  return (
    recordTimestampMillis(
      b.createdAt
    ) -
    recordTimestampMillis(
      a.createdAt
    )
  );
}


function counselorProgramLabel(
  value
) {

  const cleanValue =
    String(
      value || ""
    ).trim();


  return cleanValue ||
    "Not provided";
}


function counselorCollegeLabel(
  value
) {

  const cleanValue =
    String(
      value || ""
    ).trim();


  return canonicalCollegeName(cleanValue) ||
    "Not provided";
}


function counselingUserRoleLabel(
  value
) {

  const role =
    String(
      value ||
      ""
    ).trim();


  if (
    role ===
      "student"
  ) {

    return "Student";
  }


  if (
    role ===
      "teaching" ||
    role ===
      "faculty"
  ) {

    return "Teaching";
  }


  if (
    role ===
      "non_teaching" ||
    role ===
      "personnel"
  ) {

    return "Non-teaching";
  }


  return role ||
    "User";
}


function assessmentCaseStatusLabel(
  value
) {

  const status =
    String(
      value || ""
    ).trim();


  if (
    status ===
    "Schedule for counseling"
  ) {

    return "Counseling is recommended";
  }


  if (
    status ===
    "For referral"
  ) {

    return "Approved";
  }


  return status ||
    "For review";
}


function assessmentCaseStatusDisplayLabel(
  value
) {

  const status =
    assessmentCaseStatusLabel(
      value
    );


  return status ===
    "Concluded"
      ? "Terminated"
      : status;
}


function isCounselorReviewedAssessment(
  row
) {

  return Boolean(
    row &&
    row.reviewed === true &&
    row.reviewedByRole ===
      "counselor" &&
    assessmentCaseStatusLabel(
      row.status
    ) !== "For review"
  );
}


function assessmentTrendMetrics(
  row
) {

  const results =
    row?.instrumentResults;


  if (!results) {
    return [];
  }


  const metrics = [];


  function addMetric(
    key,
    label,
    value,
    higherIsBetter
  ) {

    const numericValue =
      Number(value);


    if (
      Number.isFinite(
        numericValue
      )
    ) {

      metrics.push({
        key,
        label,
        value:
          numericValue,
        higherIsBetter
      });
    }
  }


  addMetric(
    "who5",
    "WHO-5",
    results?.who5
      ?.percentageScore,
    true
  );


  addMetric(
    "phq9",
    "PHQ-9",
    results?.phq9
      ?.totalScore,
    false
  );


  addMetric(
    "gad7",
    "GAD-7",
    results?.gad7
      ?.totalScore,
    false
  );


  if (
    results?.dass21
      ?.depression
  ) {

    addMetric(
      "dass_depression",
      "DASS-21 Depression",
      results.dass21
        .depression
        .adjustedScore,
      false
    );


    addMetric(
      "dass_anxiety",
      "DASS-21 Anxiety",
      results.dass21
        .anxiety
        .adjustedScore,
      false
    );


    addMetric(
      "dass_stress",
      "DASS-21 Stress",
      results.dass21
        .stress
        .adjustedScore,
      false
    );

  } else {

    addMetric(
      "dass_total",
      "DASS-21 Legacy Total",
      results?.dass21
        ?.totalScore,
      false
    );
  }


  return metrics;
}


function compareReviewedAssessmentTrend(
  current,
  previous
) {

  if (
    !current ||
    !previous
  ) {

    return {
      key:
        "insufficient",

      label:
        "Not enough reviewed assessments",

      summary:
        "At least two counselor-reviewed assessments are needed to determine whether the assessment-result trend is improving.",

      improved:
        0,

      worsened:
        0,

      unchanged:
        0,

      compared:
        0
    };
  }


  const currentMetrics =
    assessmentTrendMetrics(
      current
    );


  const previousMap =
    new Map(
      assessmentTrendMetrics(
        previous
      ).map(
        metric => [
          metric.key,
          metric
        ]
      )
    );


  let improved = 0;
  let worsened = 0;
  let unchanged = 0;


  currentMetrics.forEach(
    metric => {

      const previousMetric =
        previousMap.get(
          metric.key
        );


      if (!previousMetric) {
        return;
      }


      if (
        metric.value ===
        previousMetric.value
      ) {

        unchanged += 1;
        return;
      }


      const isImprovement =
        metric.higherIsBetter
          ? metric.value >
            previousMetric.value
          : metric.value <
            previousMetric.value;


      if (isImprovement) {

        improved += 1;

      } else {

        worsened += 1;
      }
    }
  );


  const compared =
    improved +
    worsened +
    unchanged;


  if (compared === 0) {

    return {
      key:
        "insufficient",

      label:
        "Not enough comparable results",

      summary:
        "The two reviewed assessments do not contain enough matching scores to determine an assessment-result trend.",

      improved,
      worsened,
      unchanged,
      compared
    };
  }


  if (
    improved >
    worsened
  ) {

    return {
      key:
        "improving",

      label:
        "Improving",

      summary:
        `${improved} of ${compared} comparable indicators improved, ${worsened} moved in a less favorable direction, and ${unchanged} stayed the same.`,

      improved,
      worsened,
      unchanged,
      compared
    };
  }


  if (
    worsened >
    improved
  ) {

    return {
      key:
        "not-improving",

      label:
        "Not improving",

      summary:
        `${worsened} of ${compared} comparable indicators moved in a less favorable direction, ${improved} improved, and ${unchanged} stayed the same.`,

      improved,
      worsened,
      unchanged,
      compared
    };
  }


  return {
    key:
      "no-clear-change",

    label:
      "No clear change",

    summary:
      `${improved} of ${compared} comparable indicators improved, ${worsened} moved in a less favorable direction, and ${unchanged} stayed the same.`,

    improved,
    worsened,
    unchanged,
    compared
  };
}


function priorityClassName(
  priority
) {

  const cleanPriority =
    String(
      priority || ""
    )
      .trim()
      .toLowerCase()
      .replace(
        /[^a-z0-9]+/g,
        "-"
      )
      .replace(
        /^-+|-+$/g,
        ""
      );


  return `priority ${
    cleanPriority ||
    "no-assessment"
  }`;
}


function assessmentPriorityOutlineClassName(
  priority
) {

  const cleanPriority =
    String(
      priority || ""
    )
      .trim()
      .toLowerCase()
      .replace(
        /[^a-z0-9]+/g,
        "-"
      )
      .replace(
        /^-+|-+$/g,
        ""
      );


  return `assessment-priority-${
    cleanPriority ||
    "none"
  }`;
}


function counselingTimeMinutes(
  timeText
) {

  const match =
    String(
      timeText || ""
    )
      .trim()
      .match(
        /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i
      );


  if (!match) {

    return 24 * 60;
  }


  let hour =
    Number(
      match[1]
    );


  const minute =
    Number(
      match[2]
    );


  const period =
    match[3]
      .toUpperCase();


  if (
    period === "AM" &&
    hour === 12
  ) {

    hour = 0;
  }


  if (
    period === "PM" &&
    hour !== 12
  ) {

    hour += 12;
  }


  return (
    hour * 60 +
    minute
  );
}


function counselingAppointmentSortValue(
  row
) {

  const dateText =
    String(
      row?.date || ""
    ).trim();


  if (!dateText) {

    return Number.MAX_SAFE_INTEGER;
  }


  const dateValue =
    new Date(
      `${dateText}T00:00:00`
    ).getTime();


  if (
    Number.isNaN(
      dateValue
    )
  ) {

    return Number.MAX_SAFE_INTEGER;
  }


  return (
    dateValue +
    counselingTimeMinutes(
      row?.time
    ) *
      60 *
      1000
  );
}


function recordDateObject(
  value
) {

  if (!value) {
    return null;
  }


  if (
    typeof value.toDate ===
    "function"
  ) {

    return value.toDate();
  }


  if (
    typeof value.seconds ===
    "number"
  ) {

    return new Date(
      value.seconds * 1000
    );
  }


  if (
    value instanceof Date
  ) {

    return value;
  }


  const parsed =
    new Date(value);


  return Number.isNaN(
    parsed.getTime()
  )
    ? null
    : parsed;
}


function formatRecordDateTime(
  value
) {

  const date =
    recordDateObject(value);


  if (!date) {
    return "Date not available";
  }


  return date.toLocaleString(
    "en-PH",
    {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    }
  );
}


const GENERAL_USER_ROLE_VALUES = [
  "student",
  "teaching",
  "non_teaching",

  // Legacy values kept temporarily so older Firestore
  // accounts continue to work until the migration is run.
  "faculty",
  "personnel"
];


const REFERRAL_USER_ROLE_VALUES = [
  "teaching",
  "non_teaching",

  // Legacy compatibility.
  "faculty",
  "personnel"
];


function generalUserRole(
  role
) {

  return GENERAL_USER_ROLE_VALUES.includes(
    String(
      role ||
      ""
    ).trim()
  );
}


function teachingUserRole(
  role
) {

  return [
    "teaching",
    "faculty"
  ].includes(
    String(
      role ||
      ""
    ).trim()
  );
}


function nonTeachingUserRole(
  role
) {

  return [
    "non_teaching",
    "personnel"
  ].includes(
    String(
      role ||
      ""
    ).trim()
  );
}


function systemRoleLabel(
  role
) {

  const cleanRole =
    String(
      role ||
      ""
    )
      .trim()
      .toLowerCase();


  if (
    cleanRole ===
    "student"
  ) {

    return "Student";
  }


  if (
    teachingUserRole(
      cleanRole
    )
  ) {

    return "Teaching";
  }


  if (
    nonTeachingUserRole(
      cleanRole
    )
  ) {

    return "Non-teaching";
  }


  if (
    cleanRole ===
    "counselor"
  ) {

    return "Counselor";
  }


  if (
    cleanRole ===
    "super_admin"
  ) {

    return "Super Admin";
  }


  return role ||
    "—";
}


// National regular and special non-working holidays.
// 2026 dates follow Proclamation No. 1006 plus the
// separately declared Eid'l Fitr and Eid'l Adha holidays.
// 2027 dates follow Proclamation No. 1427.
// Eid holidays for 2027 can be added here once officially declared.
const COUNSELING_HOLIDAYS = {
  "2026-01-01": "New Year's Day",
  "2026-02-17": "Chinese New Year",
  "2026-03-20": "Eid'l Fitr",
  "2026-04-02": "Maundy Thursday",
  "2026-04-03": "Good Friday",
  "2026-04-04": "Black Saturday",
  "2026-04-09": "Araw ng Kagitingan",
  "2026-05-01": "Labor Day",
  "2026-05-27": "Eid'l Adha",
  "2026-06-12": "Independence Day",
  "2026-08-21": "Ninoy Aquino Day",
  "2026-08-31": "National Heroes Day",
  "2026-11-01": "All Saints' Day",
  "2026-11-02": "All Souls' Day",
  "2026-11-30": "Bonifacio Day",
  "2026-12-08": "Feast of the Immaculate Conception of Mary",
  "2026-12-24": "Christmas Eve",
  "2026-12-25": "Christmas Day",
  "2026-12-30": "Rizal Day",
  "2026-12-31": "Last Day of the Year",

  "2027-01-01": "New Year's Day",
  "2027-02-06": "Chinese New Year",
  "2027-03-25": "Maundy Thursday",
  "2027-03-26": "Good Friday",
  "2027-03-27": "Black Saturday",
  "2027-04-09": "Araw ng Kagitingan",
  "2027-05-01": "Labor Day",
  "2027-06-12": "Independence Day",
  "2027-08-21": "Ninoy Aquino Day",
  "2027-08-30": "National Heroes Day",
  "2027-11-01": "All Saints' Day",
  "2027-11-02": "All Souls' Day",
  "2027-11-30": "Bonifacio Day",
  "2027-12-08": "Feast of the Immaculate Conception of Mary",
  "2027-12-24": "Christmas Eve",
  "2027-12-25": "Christmas Day",
  "2027-12-30": "Rizal Day",
  "2027-12-31": "Last Day of the Year"
};


// Convert a local Date object to YYYY-MM-DD without UTC shifting.
function localDateKey(date) {

  const year =
    date.getFullYear();

  const month =
    String(
      date.getMonth() + 1
    ).padStart(2, "0");

  const day =
    String(
      date.getDate()
    ).padStart(2, "0");


  return `${year}-${month}-${day}`;
}


function todayDateKey() {

  return localDateKey(
    new Date()
  );
}


function isPastCounselingDate(dateKey) {

  return Boolean(
    dateKey &&
    dateKey < todayDateKey()
  );
}


function counselingHolidayName(dateKey) {

  return (
    COUNSELING_HOLIDAYS[
      dateKey
    ] || ""
  );
}


function isWeekendCounselingDate(dateKey) {

  if (!dateKey) {
    return false;
  }


  const date =
    new Date(
      `${dateKey}T00:00:00`
    );


  const day =
    date.getDay();


  return (
    day === 0 ||
    day === 6
  );
}


function isUnavailableCounselingDate(dateKey) {

  return (
    isPastCounselingDate(
      dateKey
    ) ||
    isWeekendCounselingDate(
      dateKey
    ) ||
    Boolean(
      counselingHolidayName(
        dateKey
      )
    )
  );
}


function CounselingDatePicker({
  value,
  onChange
}) {

  const initialDate =
    value
      ? new Date(
          `${value}T00:00:00`
        )
      : new Date();


  const [
    visibleMonth,
    setVisibleMonth
  ] = useState(
    new Date(
      initialDate.getFullYear(),
      initialDate.getMonth(),
      1
    )
  );


  const year =
    visibleMonth.getFullYear();

  const month =
    visibleMonth.getMonth();


  const firstWeekday =
    new Date(
      year,
      month,
      1
    ).getDay();


  const numberOfDays =
    new Date(
      year,
      month + 1,
      0
    ).getDate();


  const monthName =
    visibleMonth.toLocaleDateString(
      "en-PH",
      {
        month: "long",
        year: "numeric"
      }
    );


  const calendarCells = [];


  for (
    let blank = 0;
    blank < firstWeekday;
    blank += 1
  ) {

    calendarCells.push(
      <div
        key={`blank-${blank}`}
        className="counseling-calendar-empty"
      />
    );
  }


  for (
    let day = 1;
    day <= numberOfDays;
    day += 1
  ) {

    const date =
      new Date(
        year,
        month,
        day
      );


    const dateKey =
      localDateKey(
        date
      );


    const holidayName =
      counselingHolidayName(
        dateKey
      );


    const past =
      isPastCounselingDate(
        dateKey
      );


    const weekend =
      isWeekendCounselingDate(
        dateKey
      );


    const unavailable =
      past ||
      weekend ||
      Boolean(
        holidayName
      );


    const selected =
      value ===
      dateKey;


    calendarCells.push(

      <button

        key={dateKey}

        type="button"

        className={[
          "counseling-calendar-day",
          past
            ? "past"
            : "",
          weekend && !past
            ? "weekend"
            : "",
          holidayName
            ? "holiday"
            : "",
          selected
            ? "selected"
            : ""
        ]
          .filter(Boolean)
          .join(" ")}

        disabled={
          unavailable
        }

        title={
          holidayName
            ? `${holidayName} — unavailable`
            : past
              ? "Past date — unavailable"
              : weekend
                ? "Weekend — unavailable"
                : "Available"
        }

        onClick={
          () =>
            onChange(
              dateKey
            )
        }

      >

        <span className="calendar-day-number">
          {day}
        </span>


        {holidayName && (

          <span className="calendar-day-marker">
            Holiday
          </span>

        )}

      </button>

    );
  }


  const holidaysThisMonth =
    Object.entries(
      COUNSELING_HOLIDAYS
    )
      .filter(
        ([dateKey]) => {

          const date =
            new Date(
              `${dateKey}T00:00:00`
            );


          return (
            date.getFullYear() ===
              year &&
            date.getMonth() ===
              month
          );
        }
      )
      .sort(
        ([dateA], [dateB]) =>
          dateA.localeCompare(
            dateB
          )
      );


  const currentMonthStart =
    new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1
    );


  const previousMonth =
    new Date(
      year,
      month - 1,
      1
    );


  const previousDisabled =
    previousMonth <
    currentMonthStart;


  return (

    <div className="counseling-date-picker">

      <div className="counseling-calendar-header">

        <button
          type="button"
          className="calendar-nav-button"
          disabled={
            previousDisabled
          }
          onClick={
            () =>
              setVisibleMonth(
                previousMonth
              )
          }
        >
          ‹
        </button>


        <strong>
          {monthName}
        </strong>


        <button
          type="button"
          className="calendar-nav-button"
          onClick={
            () =>
              setVisibleMonth(
                new Date(
                  year,
                  month + 1,
                  1
                )
              )
          }
        >
          ›
        </button>

      </div>


      <div className="counseling-calendar-weekdays">

        {[
          "Sun",
          "Mon",
          "Tue",
          "Wed",
          "Thu",
          "Fri",
          "Sat"
        ].map(
          weekday => (
            <span key={weekday}>
              {weekday}
            </span>
          )
        )}

      </div>


      <div className="counseling-calendar-grid">
        {calendarCells}
      </div>


      {value && (

        <div className="selected-counseling-date">

          Selected date:
          {" "}

          <strong>
            {
              new Date(
                `${value}T00:00:00`
              ).toLocaleDateString(
                "en-PH",
                {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                  year: "numeric"
                }
              )
            }
          </strong>

        </div>

      )}


      {holidaysThisMonth.length > 0 && (

        <div className="calendar-holiday-list">

          <strong>
            Marked holidays this month
          </strong>


          {holidaysThisMonth.map(
            ([dateKey, name]) => (

              <div
                key={dateKey}
                className="calendar-holiday-row"
              >

                <span>
                  {
                    new Date(
                      `${dateKey}T00:00:00`
                    ).toLocaleDateString(
                      "en-PH",
                      {
                        month: "short",
                        day: "numeric"
                      }
                    )
                  }
                </span>

                <span>
                  {name}
                </span>

              </div>

            )
          )}

        </div>

      )}


    </div>

  );
}


// ======================================================
// CONSULTATIONS
// ======================================================

function Consultations() {

  const { user } =
    useAuth();


  const location =
    useLocation();


  const navigate =
    useNavigate();


  const rows =
    useRows(
      "consultations",
      {
        ownerId:
          user.id
      }
    );


  // Reconcile approved walk-in records by verified student number/email.
  // The server also enforces this restriction atomically on a new request.
  const walkInV19 = useStudentWalkInsV19();
  // Firebase owns the one-active-request constraint. No Firestore lock.
  const myCounselorAssignments = useRows("counselorAssignments", {
    ownerId: user.id
  });
  const myCounselorAssignment = myCounselorAssignments[0] || null;

  const activeCounselingRequest = rows.find(
    row => counselingRequestIsActive(row.status)
  ) || null;
  const counselingRequestLimitBlocked = Boolean(activeCounselingRequest) || walkInV19.loading || Boolean(walkInV19.error) || walkInV19.hasActive;


  // Use the most recent counseling request that contains an
  // assigned counselor as the user's current counselor source.
  // This avoids exposing private counselingProfiles notes to
  // Student / Teaching / Non-teaching accounts.
  const currentCounselorAssignment =
    rows.find(
      row =>
        Boolean(
          row.assignedCounselorId
        )
    ) ||
    null;


  // New users may not have an older consultation carrying their
  // counselor assignment yet. Fall back to the active counselor
  // directory for the user's department, but only when exactly
  // one active counselor exists. This prevents a first request
  // from being saved without a counselor/slot reservation.
  // Students may choose any active Guidance Counselor as their preferred counselor.
  // The existing assigned counselor remains the default when available.
  const departmentCounselors =
    useRows(
      "counselorDirectory",
      {}
    );


  const activeDepartmentCounselors =
    departmentCounselors.filter(
      counselor =>
        counselor.active ===
        true
    );


  const sameDepartmentCounselors =
    activeDepartmentCounselors.filter(
      counselor => String(counselor.department || "").trim() === String(user.department || "").trim()
    );


  const directoryCounselor =
    sameDepartmentCounselors.length ===
      1
      ? sameDepartmentCounselors[0]
      : null;


  const currentAssignedCounselorId =
    myCounselorAssignment?.assignedCounselorId ||
    currentCounselorAssignment
      ?.assignedCounselorId ||
    user.assignedCounselorId ||
    directoryCounselor
      ?.counselorId ||
    directoryCounselor
      ?.id ||
    "";


  const currentAssignedCounselorName =
    myCounselorAssignment?.assignedCounselorName ||
    currentCounselorAssignment
      ?.assignedCounselorName ||
    user.assignedCounselorName ||
    directoryCounselor
      ?.name ||
    "";


  const currentAssignedCounselorDepartment =
    myCounselorAssignment?.assignedCounselorDepartment ||
    currentCounselorAssignment
      ?.assignedCounselorDepartment ||
    user.assignedCounselorDepartment ||
    directoryCounselor
      ?.department ||
    "";


  // Preferred date/time is a request preference only. Pending requests do not reserve
  // counseling slots; the counselor confirms the actual exclusive schedule.


  const emptyRequest = {
    mode:
      "",

    date:
      "",

    time:
      "",

    category:
      "",

    preferredCounselorId:
      "",

    roleConflict:
      "",

    message:
      ""
  };


  const [form, setForm] =
    useState(
      emptyRequest
    );

  useEffect(() => {
    if (!form.preferredCounselorId && currentAssignedCounselorId) {
      setForm(current => ({ ...current, preferredCounselorId: currentAssignedCounselorId }));
    }
  }, [currentAssignedCounselorId, form.preferredCounselorId]);

  const [counselingView, setCounselingView] = useState("request");


  const [
    editingId,
    setEditingId
  ] = useState(null);


  const [
    editForm,
    setEditForm
  ] = useState(null);


  const [
    savingEdit,
    setSavingEdit
  ] = useState(false);


  const requestedRequestId =
    location.state
      ?.requestId ||
    "";


  useEffect(
    () => {

      if (!requestedRequestId && !location.state?.fromNotification) return;
      setCounselingView("updates");
      if (!requestedRequestId || rows.length === 0) return;


      const targetExists =
        rows.some(
          row =>
            row.id ===
            requestedRequestId
        );


      if (!targetExists) {
        return;
      }


      const timer =
        window.setTimeout(
          () => {

            const element =
              document.getElementById(
                `consultation-${requestedRequestId}`
              );


            element?.scrollIntoView({
              behavior:
                "smooth",

              block:
                "center"
            });
          },
          120
        );


      return () =>
        window.clearTimeout(
          timer
        );

    },

    [
      requestedRequestId,
      location.state?.fromNotification,
      rows
    ]
  );


  function clearNotificationNavigation() {

    if (
      location.state
        ?.fromNotification
    ) {

      navigate(
        location.pathname,
        {
          replace: true,
          state: {}
        }
      );
    }
  }


  function validateRequestDate(
    date
  ) {

    if (!date) {

      return (
        "Please select an available counseling date."
      );
    }


    if (
      isPastCounselingDate(
        date
      )
    ) {

      return (
        "Past dates cannot be selected for counseling."
      );
    }


    if (
      isWeekendCounselingDate(
        date
      )
    ) {

      return (
        "Weekends are unavailable for counseling. Please choose a weekday."
      );
    }


    const holidayName =
      counselingHolidayName(
        date
      );


    if (holidayName) {

      return (
        `${holidayName} is a holiday and is unavailable for counseling. Please choose another date.`
      );
    }


    return "";
  }


  function formattedRequestDate(
    date
  ) {

    if (!date) {
      return "No date selected";
    }


    return new Date(
      `${date}T00:00:00`
    ).toLocaleDateString(
      "en-PH",
      {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric"
      }
    );
  }


  const [submittingRequest, setSubmittingRequest] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (submittingRequest) return;
    if (counselingRequestLimitBlocked) {
      alert(walkInV19.hasActive ? "You have an active linked walk-in counseling record. Wait until it is Terminated before submitting a new request." : walkInV19.loading || walkInV19.error ? "Walk-in eligibility could not be verified. Please retry." : "You already have an active counseling request. Wait for it to be terminated before submitting another.");
      return;
    }
    if (!form.mode || !form.message.trim()) {
      alert("Select a counseling mode and describe your concern.");
      return;
    }
    if (!form.category?.trim()) {
      alert("Please select a counseling concern.");
      return;
    }
    const dateError = validateRequestDate(form.date);
    if (dateError) { alert(dateError); return; }
    if (!COUNSELING_TIME_SLOTS.includes(form.time)) {
      alert("Choose an available counseling time.");
      return;
    }
    const preferredCounselor = activeDepartmentCounselors.find(
      counselor => (counselor.counselorId || counselor.id) === form.preferredCounselorId
    );
    if (!preferredCounselor) {
      alert("Please choose an active preferred counselor.");
      return;
    }
    if (isRoleConflictRelevantConcern(form.category) && !form.roleConflict) {
      alert("Please answer the role-conflict question for an academic or teacher-related concern.");
      return;
    }
    if (isRoleConflictRelevantConcern(form.category) && form.roleConflict === "yes") {
      alert("Please choose a different preferred counselor to avoid a teacher-student role conflict.");
      return;
    }
    if (!window.confirm([
      "Submit this counseling request?", "",
      `Preferred counselor: ${preferredCounselor.name || preferredCounselor.counselorName || "Guidance Counselor"}`,
      `Concern: ${form.category}`,
      `Mode: ${form.mode}`,
      `Date: ${formattedRequestDate(form.date)}`,
      `Time: ${form.time}`,
      `Details: ${form.message.trim()}`
    ].join("\n"))) return;

    try {
      setSubmittingRequest(true);
      await submitCounselingRequest({
        ...form,
        roleConflict: form.roleConflict === "yes"
      });
      setForm({ ...emptyRequest, preferredCounselorId: currentAssignedCounselorId || "" });
      alert("Your counseling request was submitted successfully.");
    } catch (error) {
      console.error("Counseling request submission failed:", error);
      alert(error?.message || "Unable to submit your counseling request.");
    } finally {
      setSubmittingRequest(false);
    }
  }


  function startEdit(row) {

    setEditingId(
      row.id
    );


    setEditForm({

      mode:
        row.mode ||
        "",

      date:
        row.date ||
        "",

      time:
        COUNSELING_TIME_SLOTS.includes(
          row.time
        )
          ? row.time
          : "",

      category:
        row.category ||
        "",

      preferredCounselorId:
        row.preferredCounselorId ||
        row.assignedCounselorId ||
        currentAssignedCounselorId ||
        "",

      roleConflict:
        row.roleConflictChecked === true
          ? "no"
          : "",

      message:
        row.message ||
        ""

    });
  }


  function cancelEdit() {

    setEditingId(null);
    setEditForm(null);
  }


  async function saveEdit(e, row) {
    e.preventDefault();
    if (!editForm || savingEdit) return;
    if (!editForm.mode || !editForm.message.trim()) {
      alert("Select a counseling mode and describe your concern.");
      return;
    }
    if (!editForm.category?.trim()) {
      alert("Please select a counseling concern.");
      return;
    }
    const dateError = validateRequestDate(editForm.date);
    if (dateError) { alert(dateError); return; }
    if (!COUNSELING_TIME_SLOTS.includes(editForm.time)) {
      alert("Choose an available counseling time.");
      return;
    }
    const preferredCounselor = activeDepartmentCounselors.find(
      counselor => (counselor.counselorId || counselor.id) === editForm.preferredCounselorId
    );
    if (!preferredCounselor) {
      alert("Please choose an active preferred counselor.");
      return;
    }
    if (isRoleConflictRelevantConcern(editForm.category) && !editForm.roleConflict) {
      alert("Please answer the role-conflict question for an academic or teacher-related concern.");
      return;
    }
    if (isRoleConflictRelevantConcern(editForm.category) && editForm.roleConflict === "yes") {
      alert("Please choose a different preferred counselor to avoid a teacher-student role conflict.");
      return;
    }
    if (!window.confirm("Save changes to this pending counseling request?")) return;
    try {
      setSavingEdit(true);
      await editCounselingRequest(row.id, { ...editForm, roleConflict: editForm.roleConflict === "yes" });
      setEditingId(null);
      setEditForm(null);
      alert("Your counseling request was updated successfully.");
    } catch (error) {
      console.error("Counseling request edit failed:", error);
      alert(error?.message || "Unable to update your counseling request.");
    } finally {
      setSavingEdit(false);
    }
  }


  const consultationsLoading =
    rowsAreLoading(
      rows,
      myCounselorAssignments,
      departmentCounselors
    );


  const consultationsError =
    firstRowsError(
      rows,
      myCounselorAssignments,
      departmentCounselors
    );


  if (consultationsLoading) {

    return (
      <>
        <PageTitle
          title="Counseling Requests"
          subtitle="Request counseling and track approval or rescheduling in real time."
        />

        <section className="panel">
          <Empty
            text="Loading counseling information..."
          />
        </section>
      </>
    );
  }


  if (consultationsError) {

    return (
      <>
        <PageTitle
          title="Counseling Requests"
          subtitle="Request counseling and track approval or rescheduling in real time."
        />

        <div className="error-box">
          {consultationsError}
          <br />
          Counseling availability and requests cannot be shown safely until the data loads successfully.
        </div>
      </>
    );
  }


  return (

    <>

      <PageTitle

        title="Counseling Requests"

        subtitle="Request counseling and track approval or rescheduling in real time."

      />

      <nav className="student-counseling-tabs" aria-label="Counseling request workspace">
        <button type="button" className={counselingView === "request" ? "active" : ""} onClick={() => setCounselingView("request")}>
          New Counseling Request
        </button>
        <button type="button" className={counselingView === "updates" ? "active" : ""} onClick={() => setCounselingView("updates")}>
          My Requests <span>{rows.length + walkInV19.records.filter(record => String(record.status || "").toLowerCase() !== "terminated").length}</span>
        </button>
      </nav>
      {counselingView === "updates" && <StudentWalkInRecordsV19 state={walkInV19} mode="active" />}

      <div className="student-counseling-tabbed">

        {counselingView === "request" && (
        <>


        {
          counselingRequestLimitBlocked

            ? (

              <section className="panel">

                <h2>
                  New counseling request temporarily unavailable
                </h2>


                {
                  activeCounselingRequest

                    ? (

                      <div className="notice">

                        You already have a counseling request that is still active.
                        MindTrack allows only
                        {" "}
                        <strong>
                          one active counseling request at a time
                        </strong>
                        {" "}
                        to prevent duplicate or spam submissions.

                        <br />
                        <br />

                        Current status:
                        {" "}
                        <strong>
                          {
                            normalizeCounselingRequestStatus(
                              activeCounselingRequest.status
                            ) ||
                            "Pending approval"
                          }
                        </strong>

                        {
                          activeCounselingRequest.date &&
                          activeCounselingRequest.time &&
                          (
                            <>
                              <br />
                              Schedule:
                              {" "}
                              <strong>
                                {
                                  activeCounselingRequest.date
                                }
                                {" · "}
                                {
                                  activeCounselingRequest.time
                                }
                              </strong>
                            </>
                          )
                        }

                        <br />
                        <br />

                        You may submit another counseling request after the current
                        request is marked
                        {" "}
                        <strong>
                          Terminated.
                        </strong>

                      </div>

                    )

                    : (

                      <div className="error-box">

                        {walkInV19.hasActive
                          ? "You already have an active linked walk-in counseling record. It appears under My Requests until the counselor marks it Terminated."
                          : walkInV19.loading ? "Checking existing walk-in counseling records…"
                          : walkInV19.error ? `Walk-in eligibility cannot be verified: ${walkInV19.error}`
                          : "Your counseling-request eligibility record is not ready. Contact the Guidance Office."}

                      </div>

                    )
                }

              </section>

            )

            : (

        <form
          className="panel"
          onSubmit={submit}
        >

          <h2>
            New request
          </h2>


          <label>

            Mode

            <select

              value={
                form.mode
              }

              required

              onChange={
                e =>
                  setForm({
                    ...form,
                    mode:
                      e.target.value
                  })
              }

            >

              <option value="">
                Choose counseling mode
              </option>

              <option value="Face-to-face">
                Face-to-face
              </option>

            </select>

          </label>


          <label>
            Preferred counselor
            <select
              value={form.preferredCounselorId}
              required
              onChange={event =>
                setForm({
                  ...form,
                  preferredCounselorId: event.target.value,
                  roleConflict: ""
                })
              }
            >
              <option value="">Choose preferred counselor</option>
              {activeDepartmentCounselors.map(counselor => {
                const counselorId = counselor.counselorId || counselor.id;
                return (
                  <option key={counselorId} value={counselorId}>
                    {preferredCounselorLabel(counselor)}
                  </option>
                );
              })}
            </select>
            <small className="field-helper-text">
              You may choose an active Guidance Counselor. Your preferred counselor can review the request, subject to role-conflict and scheduling checks.
            </small>
          </label>


          <div className="counseling-date-field">

            <label>
              Preferred date
            </label>


            <CounselingDatePicker

              value={
                form.date
              }

              onChange={
                selectedDate =>
                  setForm({
                    ...form,
                    date:
                      selectedDate,

                    time:
                      ""
                  })
              }

            />

          </div>


          <label>

            Preferred time

            <select

              value={
                form.time
              }

              required

              onChange={
                e =>
                  setForm({
                    ...form,
                    time:
                      e.target.value
                  })
              }

            >

              <option value="">
                Choose preferred time
              </option>

              {COUNSELING_TIME_SLOTS.map(
                time => (

                  <option
                    key={time}
                    value={time}
                  >
                    {time}
                  </option>

                )
              )}

            </select>

          </label>


          <label>

            Concern

            <select required

              value={
                form.category
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    category:
                      e.target.value
                  })
              }

            >

              <option value="" disabled>
                Select concern
              </option>

              {COUNSELING_CONCERNS.map(item => (
                <option key={item.value} value={item.value}>
                  {item.value}
                </option>
              ))}

            </select>

          </label>


          {isRoleConflictRelevantConcern(form.category) && (
            <label>
              Counselor role-conflict check
              <select
                value={form.roleConflict}
                required
                onChange={event => setForm({ ...form, roleConflict: event.target.value })}
              >
                <option value="">Select an answer</option>
                <option value="no">No — this counselor is not currently my teacher/instructor</option>
                <option value="yes">Yes — this counselor is currently my teacher/instructor</option>
              </select>
              {form.roleConflict === "yes" && (
                <div className="role-conflict-warning">
                  Please select another preferred counselor so the academic/teacher-related concern can be handled without a role conflict.
                </div>
              )}
            </label>
          )}


          <label>

            Details *

            <textarea

              rows="4"

              value={
                form.message
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    message:
                      e.target.value
                  })
              }

              required

              minLength={2}

              placeholder="Provide details about your concern. This field is required."

            />

          </label>


          <button className="primary-button">

            Submit request

          </button>

        </form>

            )
        }
        </>
        )}

        {counselingView === "updates" && (
        <section className="panel">

          <h2>
            My requests
          </h2>


          <p
            style={{
              color: "#6a7283",
              marginTop: 0
            }}
          >
            You may edit a request after submitting it.
            Changes are sent back for counselor review.
            Completed or cancelled requests can no longer be edited.
          </p>


          {rows.length === 0

            ? (

              <Empty
                text="No counseling request yet."
              />

            )

            : rows.map(
                row => {

                  const isEditing =
                    editingId ===
                    row.id;


                  const canEdit =
                    row.status ===
                    "Pending approval";


                  return (

                    <article

                      id={
                        `consultation-${row.id}`
                      }

                      className={
                        row.id ===
                          requestedRequestId
                          ? "record-card mt-history-card notification-target-highlight"
                          : "record-card mt-history-card"
                      }
                      data-case-status={normalizeCounselingRequestStatus(row.status)}

                      key={
                        row.id
                      }

                      onClick={
                        clearNotificationNavigation
                      }

                    >


                      {isEditing &&
                      editForm

                        ? (

                          <form
                            onSubmit={
                              e =>
                                saveEdit(
                                  e,
                                  row
                                )
                            }
                          >

                            <h3
                              style={{
                                marginTop: 0,
                                color: "#173f8f"
                              }}
                            >
                              Edit counseling request
                            </h3>


                            <label>

                              Mode

                              <select

                                value={
                                  editForm.mode
                                }

                                required

                                onChange={
                                  e =>
                                    setEditForm({
                                      ...editForm,
                                      mode:
                                        e.target.value
                                    })
                                }

                              >

                                <option value="">
                                  Choose counseling mode
                                </option>

                                <option value="Face-to-face">
                                  Face-to-face
                                </option>

                              </select>

                            </label>


                            <label>
                              Preferred counselor
                              <select
                                value={editForm.preferredCounselorId || ""}
                                required
                                onChange={event => setEditForm({
                                  ...editForm,
                                  preferredCounselorId: event.target.value,
                                  roleConflict: ""
                                })}
                              >
                                <option value="">Choose preferred counselor</option>
                                {activeDepartmentCounselors.map(counselor => {
                                  const counselorId = counselor.counselorId || counselor.id;
                                  return (
                                    <option key={counselorId} value={counselorId}>
                                      {preferredCounselorLabel(counselor)}
                                    </option>
                                  );
                                })}
                              </select>
                            </label>


                            <div className="counseling-date-field">

                              <label>
                                Preferred date
                              </label>


                              <CounselingDatePicker

                                value={
                                  editForm.date
                                }

                                onChange={
                                  selectedDate =>
                                    setEditForm({
                                      ...editForm,
                                      date:
                                        selectedDate,

                                      time:
                                        ""
                                    })
                                }

                              />

                            </div>


                            <label>

                              Preferred time

                              <select

                                value={
                                  editForm.time
                                }

                                required

                                onChange={
                                  e =>
                                    setEditForm({
                                      ...editForm,
                                      time:
                                        e.target.value
                                    })
                                }

                              >

                                <option value="">
                                  Choose preferred time
                                </option>

                                {COUNSELING_TIME_SLOTS.map(
                                  time => (

                                    <option
                                      key={time}
                                      value={time}
                                    >
                                      {time}
                                    </option>

                                  )
                                )}

                              </select>

                            </label>


                            <label>

                              Concern

                              <select required

                                value={
                                  editForm.category
                                }

                                onChange={
                                  e =>
                                    setEditForm({
                                      ...editForm,
                                      category:
                                        e.target.value
                                    })
                                }

                              >

                                <option value="" disabled>
                                  Select concern
                                </option>

                                {editForm.category && !COUNSELING_CONCERNS.some(item => item.value === editForm.category) && (
                                  <option value={editForm.category}>{editForm.category} (existing concern)</option>
                                )}
                                {COUNSELING_CONCERNS.map(item => (
                                  <option key={item.value} value={item.value}>
                                    {item.value}
                                  </option>
                                ))}

                              </select>

                            </label>


                            {isRoleConflictRelevantConcern(editForm.category) && (
                              <label>
                                Counselor role-conflict check
                                <select
                                  value={editForm.roleConflict || ""}
                                  required
                                  onChange={event => setEditForm({ ...editForm, roleConflict: event.target.value })}
                                >
                                  <option value="">Select an answer</option>
                                  <option value="no">No — this counselor is not currently my teacher/instructor</option>
                                  <option value="yes">Yes — this counselor is currently my teacher/instructor</option>
                                </select>
                                {editForm.roleConflict === "yes" && (
                                  <div className="role-conflict-warning">
                                    Select another preferred counselor before saving this academic/teacher-related request.
                                  </div>
                                )}
                              </label>
                            )}


                            <label>

                              Details *

                              <textarea

                                rows="4"

                                value={
                                  editForm.message
                                }

                                onChange={
                                  e =>
                                    setEditForm({
                                      ...editForm,
                                      message:
                                        e.target.value
                                    })
                                }

                                required

                                minLength={2}

                                placeholder="Provide details about your concern. This field is required."

                              />

                            </label>


                            <div
                              style={{
                                display: "flex",
                                gap: "10px",
                                flexWrap: "wrap",
                                marginTop: "16px"
                              }}
                            >

                              <button
                                className="primary-button"
                                disabled={
                                  savingEdit
                                }
                              >
                                {
                                  savingEdit
                                    ? "Saving..."
                                    : "Save changes"
                                }
                              </button>


                              <button
                                type="button"
                                className="secondary-button"
                                disabled={
                                  savingEdit
                                }
                                onClick={
                                  cancelEdit
                                }
                              >
                                Cancel
                              </button>

                            </div>

                          </form>

                        )

                        : (

                          <>

                            <strong>
                              {row.category}
                            </strong>


                            <span className="status">
                              {
                                normalizeCounselingRequestStatus(
                                  row.status
                                )
                              }
                            </span>


                            <p>

                              {row.date}
                              {" · "}
                              {row.time}

                              {row.mode && (
                                <>
                                  {" · "}
                                  {row.mode}
                                </>
                              )}

                            </p>


                            {row.message && (

                              <p
                                style={{
                                  whiteSpace:
                                    "pre-wrap"
                                }}
                              >
                                <strong>
                                  Details:
                                </strong>
                                {" "}
                                {row.message}
                              </p>

                            )}


                            {row.assignedCounselorName && (

                              <div className="mt23-assigned-counselor-note"
                                style={{
                                  marginTop:
                                    "10px",

                                  padding:
                                    "9px 11px",

                                  borderRadius:
                                    "9px",

                                  background:
                                    "#f6f8fb",

                                  color:
                                    "#566174",

                                  fontSize:
                                    "0.84rem"
                                }}
                              >
                                Preferred counselor:
                                {" "}
                                <strong>
                                  {
                                    row.preferredCounselorName || row.assignedCounselorName
                                  }
                                </strong>

                                {
                                  row.assignedCounselorDepartment &&
                                  (
                                    <>
                                      {" · "}
                                      {
                                        row.assignedCounselorDepartment
                                      }
                                    </>
                                  )
                                }
                              </div>

                            )}


                            {row.transferStatus ===
                              "Pending approval" && (

                              <div
                                className="notice"
                                style={{
                                  marginTop:
                                    "10px"
                                }}
                              >
                                Transfer approval pending. Your current counselor
                                remains assigned until another counselor accepts
                                the transfer.
                              </div>

                            )}


                            {row.transferStatus ===
                              "Approved" && (

                              <div
                                className="success-box"
                                style={{
                                  marginTop:
                                    "10px"
                                }}
                              >
                                <strong>
                                  Transferred
                                </strong>
                                {" — "}
                                {
                                  row.assignedCounselorName ||
                                  "A new Guidance Counselor"
                                }
                                {" "}
                                is now assigned to this counseling request.
                              </div>

                            )}


                            {row.counselorRemarks && (

                              <small>

                                Counselor:
                                {" "}
                                {
                                  row.counselorRemarks
                                }

                              </small>

                            )}


                            {(Number(row.sessionNumber || 0) > 0 || row.counselorRemarks ||
                              ["Scheduled for counseling", "Rescheduled", "Follow-up Counseling", "Terminated"].includes(normalizeCounselingRequestStatus(row.status))) && (
                              <StudentCounselingSessionHistory consultationId={row.id} consultation={row} />
                            )}

                            {canEdit && (

                              <div
                                style={{
                                  marginTop:
                                    "14px"
                                }}
                              >

                                <button

                                  type="button"

                                  className="secondary-button"

                                  onClick={
                                    () =>
                                      startEdit(
                                        row
                                      )
                                  }

                                >
                                  Edit request
                                </button>

                              </div>

                            )}


                            {!canEdit && (

                              <small
                                style={{
                                  display: "block",
                                  marginTop: "12px",
                                  color: "#7b8495"
                                }}
                              >
                                This request can no longer be edited because it is {normalizeCounselingRequestStatus(row.status).toLowerCase()}.
                              </small>

                            )}

                          </>

                        )
                      }

                    </article>

                  );
                }
              )
          }

        </section>
        )}

      </div>

    </>

  );
}


// ======================================================
// PRIVATE REFERRAL COUNSELING NOTES (FIREBASE)
// ======================================================

function ReferralPrivateCounselingNotes({ referral, counselor }) {
  const emptyNotes = {
    caseHistory: "",
    counselingSessionSummary: "",
    counselorObservation: "",
    recommendations: ""
  };
  const [notes, setNotes] = useState(emptyNotes);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setNotes(emptyNotes);
    setMessage("");
    setError("");
    setLoadFailed(false);
    setLoading(true);

    if (!referral?.id || !counselor?.id) {
      setLoading(false);
      return () => { active = false; };
    }

    getReferralNotes(referral.id)
      .then(result => {
        if (active) {
          setNotes({ ...emptyNotes, ...result });
          setLoading(false);
        }
      })
      .catch(loadError => {
        if (active) {
          setError(loadError?.message || "Unable to load private referral counseling notes.");
          setLoadFailed(true); // Prevent overwriting notes that failed to load.
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, [referral?.id, counselor?.id]);

  function updateNote(field, value) {
    setNotes(current => ({ ...current, [field]: value }));
    setMessage("");
  }

  async function saveNotes() {
    if (!referral?.id || !counselor?.id || saving || loadFailed) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await saveReferralNotes(referral.id, notes);
      setMessage("Private counseling notes saved and verified in MySQL.");
    } catch (saveError) {
      console.error("Unable to save private referral counseling notes:", saveError);
      setError(saveError?.message || "Unable to save private counseling notes.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="referral-private-notes">
      {loading ? (
        <small>Loading private counseling notes...</small>
      ) : (
        <>
          {message && <div className="success-box referral-note-message">{message}</div>}
          {error && <div className="error-box referral-note-message">{error}</div>}

      <div className="referral-private-notes-heading">
        <div>
          <h4>Private counseling notes</h4>
          <small>Visible only to the currently assigned Guidance Counselor.</small>
        </div>
      </div>
          <div className="referral-private-notes-grid">
            <label>
              Case History
              <textarea rows="4" value={notes.caseHistory} disabled={saving}
                onChange={event => updateNote("caseHistory", event.target.value)}
                placeholder="Document the relevant case history." />
            </label>
            <label>
              Summary of Counseling Session
              <textarea rows="4" value={notes.counselingSessionSummary} disabled={saving}
                onChange={event => updateNote("counselingSessionSummary", event.target.value)}
                placeholder="Summarize the counseling session." />
            </label>
            <label>
              Counselor's Observation
              <textarea rows="4" value={notes.counselorObservation} disabled={saving}
                onChange={event => updateNote("counselorObservation", event.target.value)}
                placeholder="Record counselor observations." />
            </label>
            <label>
              Recommendations
              <textarea rows="4" value={notes.recommendations} disabled={saving}
                onChange={event => updateNote("recommendations", event.target.value)}
                placeholder="Record recommended actions." />
            </label>
          </div>
          <button type="button" className="secondary-button" disabled={saving || loadFailed}
            onClick={saveNotes}>
            {saving ? "Saving private notes..." : "Save private counseling notes"}
          </button>
          <small style={{ display: "block", marginTop: "8px" }}>
            Private notes are saved separately from the referral status and counselor remarks.
          </small>
        </>
      )}
    </section>
  );
}


// ======================================================
// REFERRALS
// ======================================================

// Extra PSU referral-slip fields are fetched only for an authorized viewer.
// Legacy referrals retain their recorded reason even when other slip fields are absent.
function ReferralSlipDetails({ referralId, referralStatus, counselorRemarks, lastUpdatedAt }) {
  const [slip, setSlip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSlip(null);
    setError("");
    getReferralSlip(referralId)
      .then(data => { if (active) setSlip(data); })
      .catch(err => { if (active) setError(err?.message || "Unable to load referral slip."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [referralId]);
  if (loading) return <p className="referral-slip-status">Loading referral slip...</p>;
  if (error) return <p className="referral-slip-status" role="alert">{error}</p>;
  if (!slip) return <p className="referral-slip-status">Referral slip is no longer available.</p>;
  const fields = slip.legacySlip ? [["Reason for Referral", slip.reasonForReferral]] : [
    ["Year level", slip.yearLevel], ["Age", slip.age],
    ["Address", slip.address], ["Parent / Guardian", slip.parentGuardian],
    ["Nature of Problem", slip.natureOfProblem],
    ...(slip.reasonForReferral ? [["Reason for Referral", slip.reasonForReferral]] : []),
    ["Action Taken (by referrer)", slip.actionTaken],
    ["Printed Name", slip.signatureName],
    ["Position", slip.position], ["Date", slip.submittedAt ? formatRecordDateTime(slip.submittedAt) : "Not recorded"]
  ];
  return (
    <div className="referral-slip-details">
      <h4>PSU Referral Slip Details</h4>
      {slip.legacySlip && <p className="referral-slip-status">Legacy referral — additional slip fields were not recorded.</p>}
      <div className="referral-slip-details-grid">
        {fields.map(([label, value]) => (
          <div className="review-request-detail-item" key={label}>
            <span>{label}</span>
            <strong className="review-request-details-text">{value || "Not provided"}</strong>
          </div>
        ))}
      </div>
      {referralStatus !== undefined && (
        <section className="referral-slip-counselor-update" aria-label="Counselor referral update">
          <h4>Counselor Update</h4>
          <p><strong>Current referral status:</strong> {referralStatus || "Received"}</p>
          <p><strong>Counselor remarks / instructions:</strong></p>
          <p className="referral-slip-remarks" aria-live="polite">
            {String(counselorRemarks || "").trim() || "No counselor remarks posted yet."}
          </p>
          {lastUpdatedAt && <small>Last updated: {formatRecordDateTime(lastUpdatedAt)}</small>}
          <small>Read-only update from the Guidance Counselor. Private counseling notes remain confidential.</small>
        </section>
      )}
    </div>
  );
}

function Referrals() {

  const { user } =
    useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const requestedStaffTab = new URLSearchParams(location.search).get("tab");


  const isCounselor =
    user.role ===
    "counselor";


  const isSuperAdmin =
    user.role ===
    "super_admin";


  const canSubmitReferral =
    [
      "teaching",
      "non_teaching",

      // Legacy compatibility while older user records are migrated.
      "faculty",
      "personnel"
    ].includes(
      user.role
    );


  const referralStatusOptions = [
    "Received",
    "Contacted",
    "Completed",
    "Did not show up"
  ];


  function normalizedReferralStatus(
    value
  ) {
    if (
      value === "Under review" ||
      value === "In progress"
    ) {
      return "Contacted";
    }

    if (isFinalReferralStatus(value)) {
      return String(value).trim().toLowerCase() === "completed" ? "Completed" : "Did not show up";
    }

    return referralStatusOptions.includes(
      value
    )
      ? value
      : "Received";
  }


  const [
    referralStatusDrafts,
    setReferralStatusDrafts
  ] = useState({});


  const [referralEditingId, setReferralEditingId] = useState("");

  const [
    referralRemarksDrafts,
    setReferralRemarksDrafts
  ] = useState({});


  const [
    savingReferralId,
    setSavingReferralId
  ] = useState("");


  const [
    referralUpdateMessage,
    setReferralUpdateMessage
  ] = useState("");


  const [
    referralUpdateError,
    setReferralUpdateError
  ] = useState("");


  const [
    submittingReferral,
    setSubmittingReferral
  ] = useState(false);


  const [
    referralSubmitMessage,
    setReferralSubmitMessage
  ] = useState("");


  const [
    referralSubmitError,
    setReferralSubmitError
  ] = useState("");


  const [
    selectedReferralId,
    setSelectedReferralId
  ] = useState("");
  const [ownStatusFilter, setOwnStatusFilter] = useState("All");
  const [managementQuery, setManagementQuery] = useState("");
  const [managementStatus, setManagementStatus] = useState("All");
  const [managementDepartment, setManagementDepartment] = useState("All");
  const filterManagedReferrals = list => list.filter(referral => {
    const queryText = managementQuery.trim().toLowerCase();
    return (!queryText || [referral.personName,referral.referrerName,referral.ownerName,referral.program]
      .some(value => String(value || "").toLowerCase().includes(queryText))) &&
      (managementStatus === "All" || normalizedReferralStatus(referral.status) === managementStatus) &&
      (managementDepartment === "All" || referral.department === managementDepartment);
  });
  const [referralSavedModal,setReferralSavedModal] = useState("");
  const [expandedOwnReferralId, setExpandedOwnReferralId] = useState("");
  const [staffReferralView, setStaffReferralView] = useState(
    () => requestedStaffTab === "updates" ? "updates" : "slip"
  );
  useEffect(() => {
    setStaffReferralView(requestedStaffTab === "updates" ? "updates" : "slip");
  }, [requestedStaffTab]);
  function openStaffTab(tab) {
    setStaffReferralView(tab);
    navigate(tab === "updates" ? "/referrals?tab=updates" : "/referrals", { replace: true });
  }


  const rows =
    useRows(
      "referrals",
      isSuperAdmin
        ? {}
        : isCounselor
          ? {
              assignedCounselorId:
                user.id
            }
          : {
              ownerId:
                user.id
            }
    );


  const counselorDirectory =
    useRows(
      "counselorDirectory",
      {
        active: true
      }
    );


  const managementFilters = <div className="mindtrack-referral-management-filters" aria-label="Referral filters">
    <label>Search referrals<input type="search" placeholder="Name, program or referrer" value={managementQuery} onChange={e=>setManagementQuery(e.target.value)}/></label>
    <label>Status<select value={managementStatus} onChange={e=>setManagementStatus(e.target.value)}><option>All</option>{referralStatusOptions.map(s=><option key={s}>{s}</option>)}</select></label>
    <label>College / Office<select value={managementDepartment} onChange={e=>setManagementDepartment(e.target.value)}><option>All</option>{[...new Set(rows.map(r=>r.department).filter(Boolean))].sort().map(d=><option key={d}>{d}</option>)}</select></label>
  </div>;

  const [form, setForm] =
    useState({

      personName:
        "",

      personType:
        "Student",

      department:
        "",

      program:
        "",

      natureOfProblemCategory:
        "",
      natureOfProblemOther:
        "",
      reason:
        "",

      urgency:
        "Routine",

      contact: "",
      yearLevel: "",
      age: "",
      address: "",
      parentGuardian: "",
      signatureName: user.name || "",
      position: "",
      actionTaken: ""

    });


  const referralsLoading =
    (
      isCounselor ||
      isSuperAdmin
    )
      ? rows.loading
      : rowsAreLoading(
          rows,
          counselorDirectory
        );


  const referralsError =
    (
      isCounselor ||
      isSuperAdmin
    )
      ? rows.error
      : firstRowsError(
          rows,
          counselorDirectory
        );


  async function submit(e) {

    e.preventDefault();


    if (
      isCounselor ||
      isSuperAdmin ||
      !canSubmitReferral
    ) {

      alert(
        "Only Teaching and Non-teaching users may submit referrals."
      );

      return;
    }


    setReferralSubmitMessage("");

    setReferralSubmitError("");


    if (
      !COLLEGE_OPTIONS.includes(
        form.department
      )
    ) {

      setReferralSubmitError(
        "Please select a valid college or office."
      );

      return;
    }


    if (
      form.personType === "Student" &&
      !collegePrograms(form.department).includes(form.program)
    ) {
      setReferralSubmitError(
        "Please select a valid program for the selected college."
      );
      return;
    }

    if (
      !/^\d{11}$/.test(
        form.contact
      )
    ) {

      setReferralSubmitError(
        "Contact information must contain exactly 11 digits."
      );

      return;
    }


    if (form.personType === "Student" && !form.yearLevel.trim()) {
      setReferralSubmitError("Please enter the student year level.");
      return;
    }
    if (form.age && (!Number.isInteger(Number(form.age)) || Number(form.age) < 1 || Number(form.age) > 120)) {
      setReferralSubmitError("Age must be a whole number between 1 and 120.");
      return;
    }
    if (!form.position.trim()) {
      setReferralSubmitError("Please enter your position.");
      return;
    }

    try {
      normalizeReferralNature(form.natureOfProblemCategory, form.natureOfProblemOther);
      validateReferralReason(form.reason);
    } catch (error) {
      setReferralSubmitError(error.message);
      return;
    }

    const matchingCounselors =
      counselorDirectory.filter(
        counselor =>
          canonicalCollegeName(counselor.department) ===
            canonicalCollegeName(form.department) &&
          counselor.active ===
            true
      );


    if (
      matchingCounselors.length === 0
    ) {

      setReferralSubmitError(
        "No active Guidance Counselor is configured for the selected college/office."
      );

      return;
    }


    if (
      matchingCounselors.length > 1
    ) {

      setReferralSubmitError(
        "More than one active Guidance Counselor is configured for this college/office. Please contact the Super Admin before submitting the referral."
      );

      return;
    }


    const assignedCounselor =
      matchingCounselors[0];


    const confirmed =
      window.confirm(
        `Submit this referral?\n\nReferred person: ${form.personName}\nCollege / Office: ${form.department}${form.personType === "Student" ? `\nProgram: ${form.program}` : ""}\nAssigned counselor: ${assignedCounselor.name || "Guidance Counselor"}\n\nThe assigned counselor will receive the referral. You will be notified whenever the counselor changes its status.`
      );


    if (!confirmed) {
      return;
    }


    try {

      setSubmittingReferral(
        true
      );


      // Firebase verifies the caller's staff role and resolves the counselor
      // from the ACTIVE college on the server; no client counselor ID is trusted.
      await submitReferral(form, user);


      setForm({

        personName:
          "",

        personType:
          "Student",

        department:
          "",

        program:
          "",

        natureOfProblemCategory:
          "",
        natureOfProblemOther:
          "",
        reason:
          "",

        urgency:
          "Routine",

        contact: "",
        yearLevel: "",
        age: "",
        address: "",
        parentGuardian: "",
        recommendation: "",
        signatureName: user.name || "",
        position: "",
        actionTaken: ""

      });


      setReferralSavedModal("Referral submitted successfully. The assigned counselor has been notified.");
      setReferralSubmitMessage(
        `Referral submitted successfully. ${assignedCounselor.name || "The assigned Guidance Counselor"} will review it. You will receive a notification whenever the referral status changes.`
      );


      setReferralSubmitError("");

    } catch (error) {

      console.error(
        "Unable to submit referral:",
        error
      );


      setReferralSubmitError(
        error?.code ===
          "permission-denied"

          ? "Only authorized Teaching and Non-teaching users can submit referrals."

          : (
              error?.message ||
              "Unable to submit the referral."
            )
      );

    } finally {

      setSubmittingReferral(
        false
      );
    }
  }

  async function saveReferralUpdate(
    row
  ) {

    if (
      !isCounselor ||
      !row?.id
    ) {

      return;
    }


    const currentStatus =
      normalizedReferralStatus(
        row.status
      );


    // Ignore stale status drafts after a referral reaches a final status.
    const statusLocked = isFinalReferralStatus(row.status);
    const nextStatus = statusLocked ? row.status :
      normalizedReferralStatus(
        referralStatusDrafts[
          row.id
        ] ??
        currentStatus
      );


    const nextRemarks =
      String(
        referralRemarksDrafts[
          row.id
        ] ??
        row.counselorRemarks ??
        ""
      ).trim();


    if (
      !statusLocked && !referralStatusOptions.includes(
        nextStatus
      )
    ) {

      alert(
        "Please select a valid referral status."
      );

      return;
    }


    // Action Taken belongs to the teaching/non-teaching referrer slip, not counselor review.
    const nextAction = String(row.actionTaken ?? "").trim();

    const statusChanged =
      nextStatus !==
      String(
        row.status ||
        "Received"
      );


    const remarksChanged =
      nextRemarks !==
      String(
        row.counselorRemarks ||
        ""
      ).trim();


    if (
      !statusChanged &&
      !remarksChanged
    ) {

      setReferralUpdateMessage(
        "No referral changes to save."
      );

      setReferralUpdateError("");

      return;
    }


    try {

      setSavingReferralId(
        row.id
      );

      setReferralUpdateMessage("");

      setReferralUpdateError("");


      // The Firebase service updates the referral and notifies the referrer
      // only when the status actually changes.
      await updateReferral(row.id, nextStatus, nextRemarks, nextAction);


      setReferralStatusDrafts(
        current => ({
          ...current,

          [row.id]:
            nextStatus
        })
      );


      setReferralEditingId("");

      setReferralRemarksDrafts(
        current => ({
          ...current,

          [row.id]:
            nextRemarks
        })
      );


      setReferralSavedModal("Referral changes saved successfully.");
      setReferralUpdateMessage(
        statusChanged
          ? "Referral status updated. The referrer was notified."
          : "Referral counselor remarks updated."
      );

    } catch (error) {

      console.error(
        "Unable to update referral:",
        error
      );


      setReferralUpdateError(
        error?.code ===
          "permission-denied"

          ? "You do not have permission to update this referral."

          : (
              error?.message ||
              "Unable to update the referral."
            )
      );

    } finally {

      setSavingReferralId(
        ""
      );
    }
  }


  if (referralsLoading) {

    return (
      <>
        <PageTitle
          title={
            isSuperAdmin
              ? "Referral Management"
              : isCounselor
                ? "Assigned Referrals"
                : "Referral"
          }
          subtitle={
            isSuperAdmin
              ? "Review referral records across all colleges and offices."
              : isCounselor
                ? "Referrals specifically assigned to you."
                : "Teaching and Non-teaching users may refer someone who may benefit from guidance support."
          }
        />

        <section className="panel">
          <Empty
            text="Loading referral information..."
          />
        </section>
      </>
    );
  }


  if (referralsError) {

    return (
      <>
        <PageTitle
          title={
            isSuperAdmin
              ? "Referral Management"
              : isCounselor
                ? "Assigned Referrals"
                : "Referral"
          }
          subtitle={
            isSuperAdmin
              ? "Review referral records across all colleges and offices."
              : isCounselor
                ? "Referrals specifically assigned to you."
                : "Teaching and Non-teaching users may refer someone who may benefit from guidance support."
          }
        />

        <div className="error-box">
          {referralsError}
        </div>
      </>
    );
  }


  if (isSuperAdmin) {

    const superAdminReferralRows =
      filterManagedReferrals([...rows]).sort(
        (a, b) => {
          const first =
            recordDateObject(
              a.createdAt ||
              a.updatedAt
            );

          const second =
            recordDateObject(
              b.createdAt ||
              b.updatedAt
            );

          return (
            second?.getTime?.() ||
            0
          ) - (
            first?.getTime?.() ||
            0
          );
        }
      );


    const selectedSuperAdminReferral =
      superAdminReferralRows.find(
        row =>
          row.id ===
          selectedReferralId
      ) ||
      null;


    return (
      <>

        <PageTitle
          title="Referral Management"
          subtitle="Review referral records across all colleges and offices."
        />


        <section className="panel superadmin-referrals-panel">

          {managementFilters}
          <div className="user-list-heading">

            <div>
              <h2>
                All referrals
              </h2>

              <p>
                Open a referral to view its complete information.
              </p>
            </div>

            <span className="profile-result-count">
              {superAdminReferralRows.length}
              {" "}
              {
                superAdminReferralRows.length === 1
                  ? "referral"
                  : "referrals"
              }
            </span>

          </div>


          {superAdminReferralRows.length === 0

            ? (

              <Empty
                text="No referral records yet."
              />

            )

            : (

              <div className="referral-record-list admin-referral-card-list" role="list" aria-label="All referrals">

                {superAdminReferralRows.map(
                  row => (

                    <article className="referral-record-card admin-referral-record-card" role="listitem" key={row.id}>

                      <div className="referral-record-grid admin-referral-record-grid">

                        <div className="referral-record-item referral-record-item-name">
                          <span className="referral-record-label">Name</span>
                          <strong className="referral-primary-name">
                            {row.personName || "Referred user"}
                          </strong>
                        </div>

                        <div className="referral-record-item">
                          <span className="referral-record-label">Assigned Counselor</span>
                          <div>{row.assignedCounselorName || "Not assigned"}</div>
                        </div>

                        <div className="referral-record-item">
                          <span className="referral-record-label">Record date</span>
                          <small className="referral-record-subtext">
                            {formatRecordDateTime(row.createdAt || row.updatedAt)}
                          </small>
                        </div>

                        <div className="referral-record-item">
                          <span className="referral-record-label">College / Office</span>
                          <div>{row.department || "Not provided"}</div>
                        </div>

                        <div className="referral-record-item mt50-referral-program">
                          <span className="referral-record-label">Program</span>
                          <div>{row.program || (row.personType === "Student" ? "Not provided" : "N/A")}</div>
                        </div>

                        <div className="referral-record-item referral-record-item-compact">
                          <span className="referral-record-label">Urgency</span>
                          <span className={`referral-urgency-badge ${(row.urgency || "Routine").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                            {row.urgency || "Routine"}
                          </span>
                        </div>

                        <div className="referral-record-item referral-record-item-compact">
                          <span className="referral-record-label">Status</span>
                          <span className={`status referral-status-badge referral-status-${String(normalizedReferralStatus(row.status)).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                            {normalizedReferralStatus(row.status)}
                          </span>
                        </div>



                        <div className="referral-record-item referral-record-item-action">
                          <span className="referral-record-label">Action</span>
                          <button
                            type="button"
                            className="text-button referral-view-button"
                            onClick={
                              () => {
                                setReferralUpdateMessage("");
                                setReferralUpdateError("");
                                setSelectedReferralId(row.id);
                              }
                            }
                          >
                            View Referral
                          </button>
                        </div>

                      </div>

                    </article>

                  )
                )}

              </div>

            )
          }

        </section>


        {selectedSuperAdminReferral && (

          <div
            className="review-request-modal-backdrop"
            role="presentation"
            onMouseDown={
              event => {
                if (
                  event.target ===
                  event.currentTarget
                ) {
                  setSelectedReferralId("");
                }
              }
            }
          >

            <section
              className="review-request-modal referral-review-modal"
              role="dialog"
              aria-modal="true"
              aria-label={
                `Referral details for ${
                  selectedSuperAdminReferral.personName ||
                  "referred user"
                }`
              }
            >

              <header className="review-request-modal-header">

                <div>

                  <p className="review-request-modal-eyebrow">
                    Referral Record
                  </p>

                  <div className="review-request-modal-title-row">

                    <h2>
                      {
                        selectedSuperAdminReferral.personName ||
                        "Referred user"
                      }
                    </h2>

                    <span className="status">
                      {
                        normalizedReferralStatus(
                          selectedSuperAdminReferral.status
                        )
                      }
                    </span>

                  </div>

                  <p className="review-request-modal-subtitle">
                    View the complete referral information and counselor assignment.
                  </p>

                </div>


                <button
                  type="button"
                  className="review-request-close-button"
                  onClick={
                    () =>
                      setSelectedReferralId("")
                  }
                  aria-label="Close referral details"
                >
                  ×
                </button>

              </header>


              <div className="review-request-modal-body referral-review-modal-body">

                <section className="review-request-modal-card referral-review-summary-card superadmin-referral-summary-card">

                  <h3>
                    Referral Information
                  </h3>


                  <div className="referral-review-summary-grid">

                    <div className="review-request-detail-item">
                      <span>Referred user</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.personName ||
                          "Not provided"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Type</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.personType ||
                          "User"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>College / Office</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.department ||
                          "Not provided"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Program</span>
                      <strong>{selectedSuperAdminReferral.program || (selectedSuperAdminReferral.personType === "Student" ? "Not provided" : "N/A")}</strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Submitted</span>
                      <strong>
                        {
                          formatRecordDateTime(
                            selectedSuperAdminReferral.createdAt ||
                            selectedSuperAdminReferral.updatedAt
                          )
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Referred by</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.referrerName ||
                          "Teaching / Non-teaching"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Contact</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.contact ||
                          "Not provided"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Urgency</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.urgency ||
                          "Routine"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Assigned counselor</span>
                      <strong>
                        {
                          selectedSuperAdminReferral.assignedCounselorName ||
                          "Not assigned"
                        }
                      </strong>
                    </div>


                    {
                      selectedSuperAdminReferral.counselorRemarks && (
                        <div className="review-request-detail-item full">
                          <span>Counselor remarks</span>
                          <strong className="review-request-details-text">
                            {
                              selectedSuperAdminReferral.counselorRemarks
                            }
                          </strong>
                        </div>
                      )
                    }

                  </div>

                  <ReferralSlipDetails key={selectedSuperAdminReferral.id} referralId={selectedSuperAdminReferral.id} />

                  <div className="referral-review-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      onClick={
                        () =>
                          setSelectedReferralId("")
                      }
                    >
                      Close
                    </button>
                  </div>

                </section>

              </div>

            </section>

          </div>

        )}

      </>
    );
  }


  const counselorReferralRows =
    filterManagedReferrals([...rows]).sort(
      (a, b) => {
        const first =
          recordDateObject(
            a.createdAt ||
            a.updatedAt
          );

        const second =
          recordDateObject(
            b.createdAt ||
            b.updatedAt
          );

        return (
          second?.getTime?.() ||
          0
        ) - (
          first?.getTime?.() ||
          0
        );
      }
    );


  const selectedCounselorReferral =
    counselorReferralRows.find(
      row =>
        row.id ===
        selectedReferralId
    ) ||
    null;


  const selectedReferralStatusLocked = isFinalReferralStatus(selectedCounselorReferral?.status);

  if (isCounselor) {

    return (
      <>

        <PageTitle
          title="Assigned Referrals"
          subtitle="View referrals that were routed to you through your counselor assignment."
        />
      {referralSavedModal && <div className="mindtrack-save-modal-backdrop" role="presentation">
        <section className="mindtrack-save-modal panel" role="alertdialog" aria-modal="true" aria-labelledby="referral-saved-heading" aria-describedby="referral-saved-description">
          <h2 id="referral-saved-heading">Saved successfully</h2>
          <p id="referral-saved-description">{referralSavedModal}</p>
          <button type="button" className="primary-button" autoFocus onClick={()=>setReferralSavedModal("")}>OK</button>
        </section>
      </div>}



        <section className="panel counselor-referrals-panel">

          {managementFilters}
          <div className="user-list-heading">

            <div>
              <h2>
                Referrals assigned to me
              </h2>

              <p>
                Open a referral to review its details, update the status, and manage counselor-only documentation.
              </p>
            </div>

            <span className="profile-result-count">
              {counselorReferralRows.length}
              {" "}
              {
                counselorReferralRows.length === 1
                  ? "referral"
                  : "referrals"
              }
            </span>

          </div>


          {referralUpdateMessage && (

            <div
              className="success-box"
              style={{
                marginTop:
                  "14px"
              }}
            >
              {referralUpdateMessage}
            </div>

          )}


          {referralUpdateError && (

            <div
              className="error-box"
              style={{
                marginTop:
                  "14px"
              }}
            >
              {referralUpdateError}
            </div>

          )}


          <div className="counseling-urgency-legend" aria-label="Referral urgency legend">
            <span className="referral-urgency-badge urgent">Urgent</span>
            <span className="referral-urgency-badge routine">Routine / Normal</span>
          </div>

          {counselorReferralRows.length === 0

            ? (

              <Empty
                text="No referrals are currently assigned to you."
              />

            )

            : (

              <div className="table-wrap referral-list-table-wrap counselor-referral-table-wrap" role="region" aria-label="Referrals assigned to me" tabIndex={0}>

                <table role="table" className="referral-list-table counselor-referral-table">

                  <thead role="rowgroup">

                    <tr role="row">
                      <th role="columnheader" scope="col">Referred user</th>
                      <th role="columnheader" scope="col">Referred by</th>
                      <th role="columnheader" scope="col">Type</th>
                      <th role="columnheader" scope="col">College / Office</th>
                      <th role="columnheader" scope="col">Program</th>
                      <th role="columnheader" scope="col">Submitted</th>
                      <th role="columnheader" scope="col">Urgency</th>
                      <th role="columnheader" scope="col">Status</th>
                      <th role="columnheader" scope="col">Action</th>
                    </tr>

                  </thead>


                  <tbody role="rowgroup">

                    {counselorReferralRows.map(
                      row => (

                        <tr role="row" key={row.id}>

                          <td role="cell" data-label="Referred user">
                            <strong className="referral-primary-name">
                              {row.personName || "Referred user"}
                            </strong>
                          </td>

                          <td role="cell" data-label="Referred by">
                            <strong className="referral-referrer-name">{row.referrerName || row.ownerName || "Not recorded"}</strong>
                            <div className="referral-referrer-role">
                              {row.referrerRole === "teaching" || row.referrerRole === "faculty"
                                ? "Teaching"
                                : row.referrerRole === "non_teaching" || row.referrerRole === "personnel"
                                  ? "Non-teaching"
                                  : "Role not recorded"}
                            </div>
                          </td>

                          <td role="cell" data-label="Type">
                            {row.personType || "User"}
                          </td>

                          <td role="cell" data-label="College / Office">
                            {row.department || "—"}
                          </td>

                          <td role="cell" data-label="Program">{row.program || (row.personType === "Student" ? "Not provided" : "N/A")}</td>

                          <td role="cell" data-label="Submitted">
                            {formatRecordDateTime(
                              row.createdAt ||
                              row.updatedAt
                            )}
                          </td>

                          <td role="cell" data-label="Urgency">
                            <span className={`referral-urgency-badge ${(row.urgency || "Routine").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                              {row.urgency || "Routine"}
                            </span>
                          </td>

                          <td role="cell" data-label="Status">
                            <span className={`status referral-status-badge referral-status-${String(normalizedReferralStatus(row.status)).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
                              {normalizedReferralStatus(row.status)}
                            </span>
                          </td>

                          <td role="cell" data-label="Action">
                            <button
                              type="button"
                              className="text-button referral-view-button"
                              onClick={
                                () => {
                                  setReferralUpdateMessage("");
                                  setReferralUpdateError("");
                                  setSelectedReferralId(
                                    row.id
                                  );
                                }
                              }
                            >
                              View Referral
                            </button>
                          </td>

                        </tr>

                      )
                    )}

                  </tbody>

                </table>

              </div>

            )
          }

        </section>


        {selectedCounselorReferral && (

          <div
            className="review-request-modal-backdrop"
            role="presentation"
            onMouseDown={
              event => {
                if (
                  event.target ===
                  event.currentTarget
                ) {
                  setSelectedReferralId("");
                }
              }
            }
          >

            <section
              className="review-request-modal referral-review-modal"
              role="dialog"
              aria-modal="true"
              aria-label={
                `Referral details for ${
                  selectedCounselorReferral.personName ||
                  "referred user"
                }`
              }
            >

              <header className="review-request-modal-header">

                <div>

                  <p className="review-request-modal-eyebrow">
                    Assigned Referral
                  </p>

                  <div className="review-request-modal-title-row">

                    <h2>
                      {
                        selectedCounselorReferral.personName ||
                        "Referred user"
                      }
                    </h2>

                    <span className="status">
                      {
                        normalizedReferralStatus(
                          selectedCounselorReferral.status
                        )
                      }
                    </span>

                  </div>

                  <p className="review-request-modal-subtitle">
                    Review the referral details, update its status, add counselor remarks, and manage private counseling notes.
                  </p>

                </div>


                <button
                  type="button"
                  className="review-request-close-button"
                  onClick={
                    () =>
                      setSelectedReferralId(
                        ""
                      )
                  }
                  aria-label="Close referral details"
                >
                  ×
                </button>

              </header>


              <div className="review-request-modal-body referral-review-modal-body">

                <section className="review-request-modal-card referral-review-summary-card">

                  <h3>
                    Referral Information
                  </h3>


                  <div className="referral-review-summary-grid">

                    <div className="review-request-detail-item">
                      <span>Referred user</span>
                      <strong>
                        {
                          selectedCounselorReferral.personName ||
                          "Not provided"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Type</span>
                      <strong>
                        {
                          selectedCounselorReferral.personType ||
                          "User"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>College / Office</span>
                      <strong>
                        {
                          selectedCounselorReferral.department ||
                          "Not provided"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Program</span>
                      <strong>{selectedCounselorReferral.program || (selectedCounselorReferral.personType === "Student" ? "Not provided" : "N/A")}</strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Submitted</span>
                      <strong>
                        {
                          formatRecordDateTime(
                            selectedCounselorReferral.createdAt ||
                            selectedCounselorReferral.updatedAt
                          )
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Referred by</span>
                      <strong>
                        {selectedCounselorReferral.referrerName ||
                          selectedCounselorReferral.ownerName || "Not recorded"}
                      </strong>
                      <span>
                        {selectedCounselorReferral.referrerRole === "teaching" ||
                        selectedCounselorReferral.referrerRole === "faculty"
                          ? "Teaching"
                          : selectedCounselorReferral.referrerRole === "non_teaching" ||
                            selectedCounselorReferral.referrerRole === "personnel"
                            ? "Non-teaching"
                            : "Role not recorded"}
                      </span>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Contact</span>
                      <strong>
                        {
                          selectedCounselorReferral.contact ||
                          "Not provided"
                        }
                      </strong>
                    </div>

                    <div className="review-request-detail-item">
                      <span>Urgency</span>
                      <strong>
                        {
                          selectedCounselorReferral.urgency ||
                          "Routine"
                        }
                      </strong>
                    </div>


                  </div>

                </section>

                <section className="review-request-modal-card referral-review-slip-card">
                  <ReferralSlipDetails key={selectedCounselorReferral.id} referralId={selectedCounselorReferral.id} />
                </section>

                <section className="review-request-modal-card referral-review-management-card">

                  <div className="referral-review-heading">
                    <h3>Referral Review</h3>
                    {referralEditingId !== selectedCounselorReferral.id && (
                      <button type="button" className="secondary-button"
                        onClick={() => setReferralEditingId(selectedCounselorReferral.id)}>{selectedReferralStatusLocked ? "Edit remarks" : "Edit"}</button>
                    )}
                  </div>


                  <label>
                    Referral status
                    {selectedReferralStatusLocked && (
                      <span className="optional-text referral-review-helper-text" role="status">
                        Final status. This referral status can no longer be changed.
                      </span>
                    )}

                    <select
                      value={
                        selectedReferralStatusLocked ? normalizedReferralStatus(selectedCounselorReferral.status) :
                        referralStatusDrafts[
                          selectedCounselorReferral.id
                        ] ??
                        normalizedReferralStatus(
                          selectedCounselorReferral.status
                        )
                      }
                      disabled={selectedReferralStatusLocked || referralEditingId !== selectedCounselorReferral.id || savingReferralId === selectedCounselorReferral.id}
                      onChange={
                        event =>
                          setReferralStatusDrafts(
                            current => ({
                              ...current,

                              [selectedCounselorReferral.id]:
                                event.target.value
                            })
                          )
                      }
                    >

                      {referralStatusOptions.map(
                        status => (

                          <option
                            key={status}
                            value={status}
                          >
                            {status}
                          </option>

                        )
                      )}

                    </select>

                  </label>


                  <label>
                    Counselor remarks

                    <span className="optional-text referral-review-helper-text">
                      Internal referral documentation. The referrer is notified only when the status changes.
                    </span>

                    <textarea
                      rows="4"
                      value={
                        referralRemarksDrafts[
                          selectedCounselorReferral.id
                        ] ??
                        selectedCounselorReferral.counselorRemarks ??
                        ""
                      }
                      disabled={referralEditingId !== selectedCounselorReferral.id || savingReferralId === selectedCounselorReferral.id}
                      onChange={
                        event =>
                          setReferralRemarksDrafts(
                            current => ({
                              ...current,

                              [selectedCounselorReferral.id]:
                                event.target.value
                            })
                          )
                      }
                      placeholder="Add referral review notes."
                    />

                  </label>


                  <ReferralPrivateCounselingNotes
                    referral={
                      selectedCounselorReferral
                    }
                    counselor={user}
                  />


                  {referralEditingId === selectedCounselorReferral.id && <div className="referral-review-actions">

                    <button
                      type="button"
                      className="secondary-button"
                      onClick={
                        () => {
                          setReferralEditingId("");
                          setReferralStatusDrafts(current => ({...current, [selectedCounselorReferral.id]: normalizedReferralStatus(selectedCounselorReferral.status)}));
                          setReferralRemarksDrafts(current => ({...current, [selectedCounselorReferral.id]: selectedCounselorReferral.counselorRemarks || ""}));
                        }
                      }
                    >
                      Cancel
                    </button>


                    <button
                      type="button"
                      className="primary-button"
                      disabled={
                        savingReferralId ===
                        selectedCounselorReferral.id
                      }
                      onClick={
                        () =>
                          saveReferralUpdate(
                            selectedCounselorReferral
                          )
                      }
                    >
                      {
                        savingReferralId ===
                          selectedCounselorReferral.id
                          ? "Saving..."
                          : "Save referral update"
                      }
                    </button>

                  </div>}

                </section>

              </div>

            </section>

          </div>

        )}

      </>
    );
  }


  const own = [...rows]
    .filter(row => String(row.referrerId || row.ownerId || "") === String(user.id))
    .sort((a, b) => (recordDateObject(b.createdAt)?.getTime() || 0) -
      (recordDateObject(a.createdAt)?.getTime() || 0));
  const visibleOwn = ownStatusFilter === "All"
    ? own
    : own.filter(row => normalizedReferralStatus(row.status) === ownStatusFilter);


  return (

    <>

      <PageTitle

        title="Referral"

        subtitle="Teaching and Non-teaching users may refer someone who may benefit from guidance support."

      />
      {referralSavedModal && <div className="mindtrack-save-modal-backdrop" role="presentation">
        <section className="mindtrack-save-modal panel" role="alertdialog" aria-modal="true" aria-labelledby="referral-saved-heading" aria-describedby="referral-saved-description">
          <h2 id="referral-saved-heading">Saved successfully</h2>
          <p id="referral-saved-description">{referralSavedModal}</p>
          <button type="button" className="primary-button" autoFocus onClick={()=>setReferralSavedModal("")}>OK</button>
        </section>
      </div>}
      <div className="notice referral-workflow-note">
        <strong>How referrals work:</strong> Complete the PSU Referral Slip fields and select the college/office.
        MindTrack routes the referral to the active counselor for that college.
        Follow its progress in My Referral Updates: Received, Contacted, or Completed. You will be notified when the status changes.
        This does not automatically book a counseling appointment.
      </div>

      <nav className="referral-workspace-tabs" aria-label="Referral workspace">
        <button
          type="button"
          className={staffReferralView === "slip" ? "active" : ""}
          aria-pressed={staffReferralView === "slip"}
          onClick={() => openStaffTab("slip")}
        >
          PSU Referral Slip
        </button>
        <button
          type="button"
          className={staffReferralView === "updates" ? "active" : ""}
          aria-pressed={staffReferralView === "updates"}
          onClick={() => openStaffTab("updates")}
        >
          My Referral Updates
          <span>{own.length}</span>
        </button>
      </nav>


      {referralSubmitMessage && (

        <div
          className="success-box"
          style={{
            marginBottom:
              "16px"
          }}
        >
          {referralSubmitMessage}
        </div>

      )}


      {referralSubmitError && (

        <div
          className="error-box"
          style={{
            marginBottom:
              "16px"
          }}
        >
          {referralSubmitError}
        </div>

      )}


      <div className="two-column referral-page-grid referral-tabbed-grid">


        {staffReferralView === "slip" && (
        <form
          className="panel referral-slip-form"
          onSubmit={submit}
        >


          <h2>PSU Referral Slip</h2>
          <p className="referral-slip-intro">Pangasinan State University — Guidance Referral</p>
          <label>

            Name of Student / Referred Person

            <input

              required

              value={
                form.personName
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    personName:
                      e.target.value
                  })
              }

            />

          </label>


          <label>

            Referred Person Type

            <select

              value={
                form.personType
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    personType:
                      e.target.value,
                    program:
                      e.target.value === "Student" ? form.program : ""
                  })
              }

            >

              <option>
                Student
              </option>

              <option>
                Teaching
              </option>

              <option>
                Non-teaching
              </option>

            </select>

          </label>


          <label>

            College / Office

            <select

              required

              value={
                form.department
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    department:
                      e.target.value,
                    program:
                      ""
                  })
              }

            >

              <option
                value=""
                disabled
              >
                Select college / office
              </option>


              {COLLEGE_OPTIONS.map(
                college => (

                  <option
                    key={college}
                    value={college}
                  >
                    {college}
                  </option>

                )
              )}

            </select>

          </label>

          {form.personType === "Student" && (
            <label>
              Program
              <select
                required
                value={form.program}
                disabled={!form.department}
                onChange={e => setForm({ ...form, program: e.target.value })}
              >
                <option value="" disabled>
                  {form.department ? "Select program" : "Select college first"}
                </option>
                {collegePrograms(form.department).map(program => (
                  <option key={program} value={program}>
                    {program}
                  </option>
                ))}
              </select>
            </label>
          )}

          {form.personType === "Student" && (
            <label>
              Year Level
              <select required value={form.yearLevel} onChange={e => setForm({ ...form, yearLevel: e.target.value })}>
                <option value="">Select year level</option>
                {["1st Year", "2nd Year", "3rd Year", "4th Year"].map(year =>
                  <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
          )}
          <label>
            Age (if known)
            <input type="number" min="1" max="120" step="1" value={form.age}
              onChange={e => setForm({ ...form, age: e.target.value })} />
          </label>
          <label>
            Address (if known)
            <textarea rows="2" maxLength={500} value={form.address}
              onChange={e => setForm({ ...form, address: e.target.value })} />
          </label>
          {form.personType === "Student" && (
            <label>
              Parent / Guardian (if known)
              <input maxLength={150} value={form.parentGuardian}
                onChange={e => setForm({ ...form, parentGuardian: e.target.value })} />
            </label>
          )}

          <label>

            Contact Number

            <input

              type="tel"

              inputMode="numeric"

              autoComplete="tel"

              required

              minLength={11}

              maxLength={11}

              pattern="[0-9]{11}"

              title="Enter exactly 11 digits."

              placeholder="09XXXXXXXXX"

              value={
                form.contact
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    contact:
                      e.target.value
                        .replace(
                          /\D/g,
                          ""
                        )
                        .slice(
                          0,
                          11
                        )
                  })
              }

            />

          </label>


          <label>

            Urgency

            <select

              value={
                form.urgency
              }

              onChange={
                e =>
                  setForm({
                    ...form,
                    urgency:
                      e.target.value
                  })
              }

            >

              <option>
                Routine
              </option>

              <option>
                Urgent
              </option>

            </select>

          </label>


          <label>
            Nature of Problem
            <select
              required
              value={form.natureOfProblemCategory}
              onChange={e => setForm({ ...form, natureOfProblemCategory: e.target.value, natureOfProblemOther: "" })}
            >
              <option value="" disabled>Select nature of problem</option>
              {REFERRAL_NATURE_OPTIONS.map(option => (
                <option key={option} value={option}>
                  {option === "Relationship" ? "Relationship (romantic / friends)" : option}
                </option>
              ))}
            </select>
          </label>
          {form.natureOfProblemCategory === "Others" && (
            <label>
              Please specify (Others)
              <input required minLength={3} maxLength={250}
                value={form.natureOfProblemOther}
                onChange={e => setForm({ ...form, natureOfProblemOther: e.target.value })}
                placeholder="Briefly specify the nature of the concern" />
            </label>
          )}
          <label>
            Reason for Referral
            <textarea required rows="4" minLength={3} maxLength={3000}
              value={form.reason}
              onChange={e => setForm({ ...form, reason: e.target.value })}
              placeholder="Explain the concern and why guidance support is requested." />
          </label>


          <label>
            Action Taken
            <textarea rows="3" maxLength={3000} value={form.actionTaken || ""}
              onChange={e => setForm({ ...form, actionTaken: e.target.value })}
              placeholder="Record any initial action already taken, if applicable." />
          </label>
          <div className="referral-slip-signature">
            <label>
              Printed Name
              <input readOnly value={user.name || ""} aria-describedby="referral-printed-name-help" />
              <small id="referral-printed-name-help">Automatically taken from your registered account.</small>
            </label>
            <label>
              Position
              <input required maxLength={120} value={form.position}
                onChange={e => setForm({ ...form, position: e.target.value })}
                placeholder={user.role === "teaching" || user.role === "faculty" ? "e.g., Instructor" : "e.g., Administrative Staff"} />
            </label>
            <p className="referral-slip-date">Date: Recorded automatically when submitted.</p>

          </div>

          <button
            type="submit"
            className="primary-button referral-submit-button"
            disabled={
              submittingReferral ||
              !canSubmitReferral
            }
          >

            {
              submittingReferral
                ? "Submitting referral..."
                : "Submit referral"
            }

          </button>

        </form>
        )}

        {staffReferralView === "updates" && (
        <section className="panel referral-updates-panel">

          <h2>
            My Referral Updates
          </h2>


          <p className="referral-updates-intro">
            View the latest status of your submitted referrals. MindTrack also notifies you when a counselor updates a referral.
          </p>


          <div className="referral-update-summary" aria-label="My referral status summary">
            {referralStatusOptions.map(status => (
              <div className="referral-update-count" key={status}>
                <strong>{own.filter(row => normalizedReferralStatus(row.status) === status).length}</strong>
                <span>{status}</span>
              </div>
            ))}
          </div>
          <div className="referral-update-controls">
            <label>Filter status
              <select value={ownStatusFilter} onChange={e => setOwnStatusFilter(e.target.value)}>
                <option value="All">All statuses</option>
                {referralStatusOptions.map(status => <option key={status} value={status}>{status}</option>)}
              </select>
            </label>
            <button type="button" className="secondary-button referral-refresh-button"
              onClick={() => window.dispatchEvent(new Event("mindtrack:referrals-changed"))}>
              Refresh Updates
            </button>
          </div>
          {own.length === 0

            ? (

              <Empty
                text="No referral submitted."
              />

            )

            : visibleOwn.length === 0 ? (
                <Empty text={`No referrals with status ${ownStatusFilter}.`} />
              ) : visibleOwn.map(
                row => (

                  <article
                    className="record-card referral-update-card"
                    key={
                      row.id
                    }
                  >

                    <strong>
                      {
                        row.personName
                      }
                    </strong>


                    <span className="status">
                      {
                        normalizedReferralStatus(
                          row.status
                        )
                      }
                    </span>


                    <p>

                      {
                        row.personType
                      }

                      {" · "}

                      {
                        row.department
                      }

                      {row.program && (<> {" · "} {row.program} </>)}

                      {" · "}

                      {
                        row.urgency
                      }

                    </p>


                    <small className="referral-update-date">
                      Last updated: {formatRecordDateTime(row.updatedAt || row.createdAt)}
                    </small>
                    {row.updatedByName && (

                      <small
                        style={{
                          display:
                            "block",

                          marginTop:
                            "6px"
                        }}
                      >
                        Last updated by:
                        {" "}
                        {
                          row.updatedByName
                        }
                      </small>

                    )}

                    <button type="button" className="text-button referral-slip-toggle"
                      aria-expanded={expandedOwnReferralId === row.id}
                      onClick={() => setExpandedOwnReferralId(current => current === row.id ? "" : row.id)}>
                      {expandedOwnReferralId === row.id ? "Hide referral slip" : "View referral slip"}
                    </button>
                    {expandedOwnReferralId === row.id && (
                      <ReferralSlipDetails
                        key={row.id}
                        referralId={row.id}
                        referralStatus={normalizedReferralStatus(row.status)}
                        counselorRemarks={row.counselorRemarks}
                        lastUpdatedAt={row.updatedAt || row.createdAt}
                      />
                    )}
                  </article>

                )
              )
          }

        </section>
        )}

      </div>

    </>

  );
}


// ======================================================
// RATINGS & FEEDBACK
// STUDENT / TEACHING / NON-TEACHING
// ======================================================

function Feedback() {

  const { user } =
    useAuth();


  const allowedRoles =
    GENERAL_USER_ROLE_VALUES;


  const [rating, setRating] =
    useState(0);

  const [category, setCategory] =
    useState(
      "Overall Experience"
    );

  const [feedback, setFeedback] =
    useState("");

  const [saving, setSaving] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const [error, setError] =
    useState("");

  const [history, setHistory] =
    useState([]);

  const [historyLoading, setHistoryLoading] =
    useState(true);

  const [historyError, setHistoryError] =
    useState("");


  useEffect(() => {
    if (!user?.id || !allowedRoles.includes(user.role)) {
      setHistory([]);
      setHistoryLoading(false);
      return undefined;
    }
    let active = true;
    let requestVersion = 0;
    setHistory([]);
    setHistoryLoading(true);
    setHistoryError("");

    async function loadHistory() {
      const version = ++requestVersion;
      try {
        const records = await listMyMindTrackFeedback(user.id);
        if (!active || version !== requestVersion) return;
        setHistory(records);
        setHistoryError("");
      } catch (err) {
        if (!active || version !== requestVersion) return;
        console.error("Unable to load Firebase feedback history:", err);
        setHistoryError(err?.message || "Unable to load your feedback history.");
      } finally {
        if (active && version === requestVersion) setHistoryLoading(false);
      }
    }

    void loadHistory();
    window.addEventListener("focus", loadHistory);
    window.addEventListener("mindtrack:feedback-changed", loadHistory);
    return () => {
      active = false;
      requestVersion += 1;
      window.removeEventListener("focus", loadHistory);
      window.removeEventListener("mindtrack:feedback-changed", loadHistory);
    };
  }, [user?.id, user?.role]);

  if (
    !allowedRoles.includes(
      user.role
    )
  ) {

    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }


  async function submit(e) {

    e.preventDefault();

    setMessage("");
    setError("");


    if (
      rating < 1 ||
      rating > 5
    ) {

      setError(
        "Please select a rating from 1 to 5 stars."
      );

      return;
    }


    try {

      setSaving(true);


      // Firestore Security Rules verifies user_id against the authenticated Firebase session.
      const saved = await submitMindTrackFeedback({
        rating,
        category,
        feedback
      });
      setHistory(previous => [saved, ...previous.filter(row => row.id !== saved.id)]);

      setRating(0);

      setCategory(
        "Overall Experience"
      );

      setFeedback("");

      setMessage(
        "Thank you. Your rating and feedback were submitted successfully."
      );

    } catch (err) {

      console.error(
        "Feedback submission error:",
        err
      );


      setError(err?.message || "Unable to submit your feedback to MindTrack.");

    } finally {

      setSaving(false);

    }
  }


  return (

    <>

      <PageTitle
        title="Ratings & Feedback"
        subtitle="Share your experience with MindTrack. Your feedback helps improve the system."
      />


      <div className="feedback-page-layout">


        <form
          className="panel feedback-form-panel"
          onSubmit={submit}
        >

          <h2>
            Rate your MindTrack experience
          </h2>

          <p className="feedback-help-text">
            Select from 1 to 5 stars. Five stars means an excellent experience.
          </p>


          <div
            className="star-rating"
            role="radiogroup"
            aria-label="MindTrack rating"
          >

            {[1, 2, 3, 4, 5].map(
              value => (

                <button
                  key={value}
                  type="button"
                  className={
                    value <= rating
                      ? "star-button selected"
                      : "star-button"
                  }
                  onClick={
                    () =>
                      setRating(value)
                  }
                  aria-label={
                    `${value} star${value > 1 ? "s" : ""}`
                  }
                  aria-pressed={
                    value === rating
                  }
                >

                  <Star
                    size={34}
                    fill={
                      value <= rating
                        ? "currentColor"
                        : "none"
                    }
                  />

                </button>

              )
            )}

          </div>


          <div className="rating-label">

            {rating === 5
              ? "Excellent"
              : rating === 4
                ? "Very Good"
                : rating === 3
                  ? "Good"
                  : rating === 2
                    ? "Fair"
                    : rating === 1
                      ? "Poor"
                      : "Select a rating"}

          </div>


          <label>
            Feedback Category

            <select
              value={category}
              onChange={
                e =>
                  setCategory(
                    e.target.value
                  )
              }
            >

              <option>
                Overall Experience
              </option>

              <option>
                Ease of Use
              </option>

              <option>
                System Performance
              </option>

              {user.role === "student" && (
                <>
                  <option>Assessment</option>
                  <option>Counseling</option>
                </>
              )}

              <option>
                Privacy and Security
              </option>

              <option>
                Interface / Design
              </option>

              <option>
                Other
              </option>

            </select>

          </label>


          <label>
            Feedback
            {" "}

            <span className="optional-text">
              (Optional)
            </span>

            <textarea
              rows="5"
              value={feedback}
              onChange={
                e =>
                  setFeedback(
                    e.target.value
                  )
              }
              maxLength={1000}
              placeholder="Tell us what you liked, what was difficult, or what we can improve."
            />

          </label>


          <div className="feedback-character-count">
            {feedback.length}/1000
          </div>


          {message && (
            <div className="success-box">
              {message}
            </div>
          )}


          {error && (
            <div className="error-box">
              {error}
            </div>
          )}


          <button
            className="primary-button"
            disabled={
              saving ||
              rating === 0
            }
          >

            {saving
              ? "Submitting..."
              : "Submit Feedback"}

          </button>


          <div className="profile-note">

            Ratings & Feedback is for improving the MindTrack system.
            It is separate from the formal research acceptability questionnaire.

          </div>

        </form>


        <section className="panel feedback-history-panel">

          <h2>
            My Feedback History
          </h2>


          {historyLoading

            ? (

              <Empty
                text="Loading your feedback..."
              />

            )

            : historyError

              ? (

                <div className="error-box">
                  {historyError}
                </div>

              )

            : history.length === 0

              ? (

                <Empty
                  text="You have not submitted any feedback yet."
                />

              )

              : (

                <div className="feedback-history-list">

                  {history.map(
                    item => (

                      <article
                        key={item.id}
                        className="feedback-history-card"
                      >

                        <div className="feedback-history-top">

                          <div className="feedback-stars-text">
                            {
                              "★".repeat(
                                Number(
                                  item.rating || 0
                                )
                              )
                            }
                            {
                              "☆".repeat(
                                Math.max(
                                  0,
                                  5 -
                                  Number(
                                    item.rating || 0
                                  )
                                )
                              )
                            }
                          </div>

                          <small>
                            {
                              formatFeedbackDate(
                                item.createdAt
                              )
                            }
                          </small>

                        </div>


                        <strong>
                          {
                            item.category ||
                            "Overall Experience"
                          }
                        </strong>


                        <p>
                          {
                            item.feedback?.trim()
                              ? item.feedback
                              : "No written comment."
                          }
                        </p>

                      </article>

                    )
                  )}

                </div>

              )
          }

        </section>

      </div>

    </>

  );
}


function feedbackTimestamp(value) {

  if (!value) {
    return 0;
  }


  if (
    typeof value.toMillis ===
    "function"
  ) {
    return value.toMillis();
  }


  if (
    typeof value.seconds ===
    "number"
  ) {
    return value.seconds * 1000;
  }


  const parsed =
    new Date(value).getTime();


  return Number.isNaN(parsed)
    ? 0
    : parsed;
}


function formatFeedbackDate(value) {

  const timestamp =
    feedbackTimestamp(value);


  if (!timestamp) {
    return "Just now";
  }


  return new Date(
    timestamp
  ).toLocaleString();

}


// ======================================================
// USER PROFILE
// ======================================================

function Profile() {

  const {
    user,
    updateProfile
  } = useAuth();

  const allowedRoles =
    GENERAL_USER_ROLE_VALUES;

  const [form, setForm] =
    useState({
      phoneNumber:
        user?.phoneNumber || "",

      address:
        user?.address || "",

      facebookAccount:
        user?.facebookAccount || "",

      contactPersonName:
        user?.contactPersonName || "",

      contactPersonPhone:
        user?.contactPersonPhone || ""
    });


  const [saving, setSaving] =
    useState(false);

  const [message, setMessage] =
    useState("");

  const [error, setError] =
    useState("");


  useEffect(
    () => {

      setForm({
        phoneNumber:
          user?.phoneNumber || "",

        address:
          user?.address || "",

        facebookAccount:
          user?.facebookAccount || "",

        contactPersonName:
          user?.contactPersonName || "",

        contactPersonPhone:
          user?.contactPersonPhone || ""
      });

    },
    [
      user?.phoneNumber,
      user?.address,
      user?.facebookAccount,
      user?.contactPersonName,
      user?.contactPersonPhone
    ]
  );


  if (
    !allowedRoles.includes(
      user.role
    )
  ) {

    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }


  function change(e) {

    const {
      name,
      value
    } = e.target;


    const phoneFields = ["phoneNumber", "contactPersonPhone"];
    const nextValue = phoneFields.includes(name)
      ? sanitizePhilippineMobileInput(value)
      : value;


    setForm(
      current => ({
        ...current,
        [name]: nextValue
      })
    );
  }


  async function submit(e) {

    e.preventDefault();

    setMessage("");
    setError("");


    if (
      !form.phoneNumber.trim()
    ) {

      setError(
        "Please enter your phone number."
      );

      return;
    }


    if (
      !normalizePhilippineMobile(form.phoneNumber)
    ) {

      setError(
        PH_MOBILE_FORMAT_ERROR
      );

      return;
    }


    if (
      !form.contactPersonName.trim()
    ) {

      setError(
        "Please enter your contact person's name."
      );

      return;
    }


    if (
      !form.contactPersonPhone.trim()
    ) {

      setError(
        "Please enter your contact person's phone number."
      );

      return;
    }


    if (
      !normalizePhilippineMobile(form.contactPersonPhone)
    ) {

      setError(
        PH_MOBILE_FORMAT_ERROR
      );

      return;
    }


    if (areSamePhilippineMobileNumbers(form.phoneNumber, form.contactPersonPhone)) {
      setError("Your emergency contact number must be different from your personal phone number.");
      return;
    }

    if (
      !form.address.trim()
    ) {

      setError(
        "Please enter your address."
      );

      return;
    }


    try {

      setSaving(true);


      await updateProfile({
        phoneNumber:
          form.phoneNumber,

        address:
          form.address,

        facebookAccount:
          form.facebookAccount,

        contactPersonName:
          form.contactPersonName,

        contactPersonPhone:
          form.contactPersonPhone
      });


      setMessage(
        "Profile updated successfully."
      );

    } catch (err) {

      console.error(
        "Profile update error:",
        err
      );


      setError(
        err.message ||
        "Unable to update your profile."
      );

    } finally {

      setSaving(false);
    }
  }


  return (

    <>

      <PageTitle
        title="My Profile"
        subtitle="View your account information and keep your personal contact details updated."
      />


      <div className="profile-layout">


        <section className="panel profile-summary-card">

          <div
            className="profile-avatar"
            aria-hidden="true"
          >

            {
              user.name
                ?.trim()
                ?.charAt(0)
                ?.toUpperCase() ||
              "U"
            }

          </div>


          <h2>
            {user.name}
          </h2>

          <p>
            {user.email}
          </p>


          <div className="profile-role-badge">

            {
              systemRoleLabel(
                user.role
              )
            }

          </div>

        </section>


        <section className="panel profile-form-panel">

          <h2>
            Account Information
          </h2>


          <div className="profile-grid">

            <label>
              Full Name

              <input
                value={
                  user.name ||
                  ""
                }
                readOnly
              />
            </label>


            <label>
              Email

              <input
                value={
                  user.email ||
                  ""
                }
                readOnly
              />
            </label>


            <label>
              Account Type

              <input
                value={
                  systemRoleLabel(
                    user.role
                  )
                }
                readOnly
              />
            </label>


            <label>
              College / Office

              <input
                value={
                  user.department ||
                  ""
                }
                readOnly
              />
            </label>


            {user.role === "student" && (

              <label className="full-width-field">
                Program

                <input
                  value={
                    user.program ||
                    "Not provided"
                  }
                  readOnly
                />
              </label>

            )}


            <label>

              {
                user.role ===
                "student"

                  ? "Student Number"

                  : "Employee Number"
              }

              <input
                value={
                  user.userNumber ||
                  ""
                }
                readOnly
              />
            </label>

          </div>


          <div className="profile-note">

            Account type, college/office, program, email, and student/employee number are locked here to protect account and department records.

          </div>


          <form onSubmit={submit}>

            <h2>
              Personal Information
            </h2>


            <div className="profile-grid">

              <label>
                Phone Number

                <input
                  type="tel"
                  name="phoneNumber"
                  value={
                    form.phoneNumber
                  }
                  onChange={change}
                  inputMode="tel"
                  pattern={PH_MOBILE_INPUT_PATTERN}
                  minLength={11}
                  maxLength={13}
                  title="Use 09XXXXXXXXX or +639XXXXXXXXX."
                  placeholder="09XXXXXXXXX or +639XXXXXXXXX"
                  required
                />
              </label>


              <label>

                Facebook Account
                {" "}

                <span className="optional-text">
                  (Optional)
                </span>

                <input
                  type="text"
                  name="facebookAccount"
                  value={
                    form.facebookAccount
                  }
                  onChange={change}
                />
              </label>


              <label className="full-width-field">
                Address

                <textarea
                  name="address"
                  rows="3"
                  value={
                    form.address
                  }
                  onChange={change}
                  required
                />
              </label>

            </div>


            <h2>
              Contact Person
            </h2>

            <p className="profile-note">
              Contact person information is required for user safety.
            </p>


            <div className="profile-grid">

              <label>
                Contact Person Name

                <input
                  type="text"
                  name="contactPersonName"
                  value={
                    form.contactPersonName
                  }
                  onChange={change}
                  required
                />
              </label>


              <label>
                Contact Person Phone Number

                <input
                  type="tel"
                  name="contactPersonPhone"
                  value={
                    form.contactPersonPhone
                  }
                  onChange={change}
                  inputMode="tel"
                  pattern={PH_MOBILE_INPUT_PATTERN}
                  minLength={11}
                  maxLength={13}
                  title="Use 09XXXXXXXXX or +639XXXXXXXXX."
                  placeholder="09XXXXXXXXX or +639XXXXXXXXX"
                  required
                />
              </label>

            </div>


            {message && (
              <div className="success-box">
                {message}
              </div>
            )}


            {error && (
              <div className="error-box">
                {error}
              </div>
            )}


            <button
              className="primary-button"
              disabled={saving}
            >

              {
                saving
                  ? "Saving..."
                  : "Save Profile"
              }

            </button>

          </form>

        </section>

        {user.role === "student" && <StudentVacantTime studentId={user.id} />}

      </div>

    </>

  );
}


// ======================================================
// USER PROFILES - COUNSELOR / SUPER ADMIN (READ ONLY)
// ======================================================

function UserProfiles() {

  const { user } =
    useAuth();


  const allowedRoles = [
    "counselor",
    "super_admin"
  ];


  if (
    !allowedRoles.includes(
      user.role
    )
  ) {

    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }


  return (
    <UserProfilesContent
      currentUser={user}
    />
  );
}


// V27: shared account list presentation; no changes to account authorization.
function AccountListIdentityV27({ account, roleLabel, status, showApproval = true, transferred = false, showEmail = false, program = account.program }) {
  return <div className="mt27-account-identity">
    <strong className="mt27-account-name">{account.name || "Unnamed account"}</strong>
    <div className="mt27-account-role">{roleLabel}</div>
    {showApproval && <div className="mt27-account-statuses">
      <span className={`account-approval-badge ${status === "Approved" ? "approved" : status === "Pending approval" ? "pending" : status === "Rejected" ? "rejected" : "unknown"}`}>{status}</span>
      {transferred && <span className="transferred-table-badge">Transferred</span>}
    </div>}
    {!showApproval && transferred && <span className="transferred-table-badge">Transferred</span>}
    {showApproval && status === "Pending approval" && account.emailVerified !== true &&
      <div className="mt27-account-verification"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>Awaiting email verification</div>}
    <div className="mt27-account-meta">
      {showEmail && <span>{account.email || "—"}</span>}
      <span>{account.department || "—"}</span>
      <span>{program || "—"}</span>
    </div>
  </div>;
}

function AccountViewIconV27() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>;
}

function AccountAutoRefreshLabelV27() {
  return <p className="mt27-account-refresh-label"><span aria-hidden="true" className="mt27-refresh-dot"/> List refreshes automatically</p>;
}

function AccountIntegrityNoticeV24({ issues }) {
  if (!issues || !(issues.orphanProfiles || issues.missingProfile || issues.identityMismatch)) return null;
  return <div className="error-box profile-approval-notice" role="status">
    Some records require administrator reconciliation and are excluded from approval: {issues.orphanProfiles || 0} profile(s) without an authentication account, {issues.missingProfile || 0} account(s) without a valid profile, {issues.identityMismatch || 0} identity mismatch(es). No records were deleted. Do not approve or recreate them using a name match.
  </div>;
}

function UserProfilesContent({
  currentUser
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const profileIdFromUrl = readScreenId(location.search, 'profile');
  const closingProfileIdV19Ref = useRef("");
  const closeProfile = () => {
    closingProfileIdV19Ref.current = profileIdFromUrl;
    navigate(screenRouteWithParams(location, { profile: null }), { replace: true, state: null });
    setSelected(null);
  };
  const isSuperAdmin = currentUser.role === "super_admin";
  const [transferSuccessV37, setTransferSuccessV37] = useState(false);
  const transferInFlightV37 = useRef(false);
  const profileRows = useRows("users", { autoRefresh: isSuperAdmin });
  const [locallyApprovedIds, setLocallyApprovedIds] = useState([]);
  const [approvingAccountId, setApprovingAccountId] = useState("");
  const [rejectingAccountId, setRejectingAccountId] = useState("");
  const [approvalMessage, setApprovalMessage] = useState("");
  const [approvalError, setApprovalError] = useState("");

  const [locallyRejectedProfiles, setLocallyRejectedProfiles] = useState([]);
  const accountApprovalStatus = account =>
    locallyRejectedProfiles.includes(String(account?.id || "")) ? "Rejected" :
    locallyApprovedIds.includes(String(account?.id || "")) ? "Approved" : account?.approvalStatus || "Unknown";

  // The server returns all accounts for Super Admin and only actively
  // assigned students for a counselor. No Firestore transferAccess query.
  const combinedRows = profileRows;
  const loadingUsers = profileRows.loading;
  const usersError = profileRows.error;

  const profileTransferCounselorRows = useRows(
    "counselorDirectory",
    isSuperAdmin ? { disabled: true } : { active: true }
  );
  const profileTransferCounselors = useMemo(() =>
    profileTransferCounselorRows
      .filter(counselor => counselor.active === true && (counselor.counselorId || counselor.id))
      .map(counselor => ({ ...counselor, id: counselor.counselorId || counselor.id })),
    [profileTransferCounselorRows]
  );

  const users =
    combinedRows.filter(
      account => {

        const role =
          String(
            account.role || ""
          )
            .trim()
            .toLowerCase();

        return generalUserRole(
          role
        ) && (isSuperAdmin || isRegisteredAssignedOrFormerStudent(account, currentUser));
      }
    );


  const [selected, setSelected] =
    useState(null);
  const requestedStudentProfileId = location.state?.openStudentProfileId;
  useEffect(() => {
    const id = requestedStudentProfileId || profileIdFromUrl;
    if (!id) { closingProfileIdV19Ref.current = ""; return; }
    if (closingProfileIdV19Ref.current === id || loadingUsers || usersError || String(selected?.id) === String(id)) return;
    // Restore only a profile returned by the role-filtered users endpoint.
    const requestedStudent = users.find(account => String(account.id) === String(id) && accountApprovalStatus(account) !== "Rejected");
    if (requestedStudent) {
      setSelected(requestedStudent);
      if (requestedStudentProfileId) {
        navigate(screenRouteWithParams(location, { profile: requestedStudent.id }), { replace: true, state: null });
      }
    }
  }, [requestedStudentProfileId, profileIdFromUrl, loadingUsers, usersError, users.length, selected?.id]);
  const [deletingStudentId, setDeletingStudentId] = useState(null);

  async function confirmDeleteTestStudent(account) {
    if (!isSuperAdmin || !["student", "teaching", "non_teaching"].includes(String(account?.role || "").toLowerCase()) || !account?.id || deletingStudentId) return;
    const confirmation = window.prompt(
      `PERMANENTLY DELETE ACCOUNT: ${account.name || account.id}\n\n` +
      "This permanently removes the account and may delete linked data. " +
      "This cannot be undone. Only proceed for an authorized disposable TEST account.\n\n" +
      "Type DELETE ACCOUNT to continue:"
    );
    if (confirmation !== "DELETE ACCOUNT") return;
    const reason = window.prompt("Enter an audit reason (10–500 characters):");
    if (reason === null) return;
    if (!window.confirm(`FINAL CONFIRMATION: Permanently delete ${account.name || account.id}?`)) return;
    setDeletingStudentId(account.id);
    try {
      await deleteTestStudentAccount(account.id, reason, confirmation, account.role);
      closeProfile();
      alert("Account permanently deleted. The user list will refresh.");
    } catch (error) {
      alert(error?.message || "Unable to delete the test student.");
    } finally {
      setDeletingStudentId(null);
    }
  }


  const [selectedCollege, setSelectedCollege] =
    useState(
      isSuperAdmin
        ? "All Colleges / Offices"
        : currentUser.department
    );

  const [selectedProgram, setSelectedProgram] =
    useState("All Programs");

  const [selectedTransferStatus, setSelectedTransferStatus] =
    useState("All Users");


  function isTransferredAccount(account) {
    return account.transferActive === true;
  }

  const collegeOptions =
    Array.from(
      new Set(
        users.map(
          account =>
            String(
              account.department || ""
            ).trim()
        ).filter(Boolean)
      )
    ).sort(
      (a, b) =>
        a.localeCompare(b)
    );


  const usersForProgramOptions =
    users.filter(
      account =>
        (
          !isSuperAdmin ||
          selectedCollege ===
            "All Colleges / Offices" ||
          account.department ===
            selectedCollege
        ) &&
        account.role ===
          "student" &&
        String(
          account.program || ""
        ).trim()
    );


  const programOptions =
    Array.from(
      new Set(
        usersForProgramOptions.map(
          account =>
            String(
              account.program
            ).trim()
        )
      )
    ).sort(
      (a, b) =>
        a.localeCompare(b)
    );


  const visibleUsers =
    users
      .filter(
        account => {

          const collegeMatches =
            !isSuperAdmin ||
            selectedCollege ===
              "All Colleges / Offices" ||
            account.department ===
              selectedCollege;

          const programMatches =
            selectedProgram ===
              "All Programs" ||
            (
              account.role ===
                "student" &&
              account.program ===
                selectedProgram
            );

          const transferred =
            isTransferredAccount(
              account
            );

          const transferMatches =
            selectedTransferStatus ===
              "All Users" ||
            (
              selectedTransferStatus ===
                "Transferred" &&
              transferred
            ) ||
            (
              selectedTransferStatus ===
                "Not Transferred" &&
              !transferred
            );

          return (
            collegeMatches &&
            programMatches &&
            transferMatches &&
            (!isSuperAdmin || accountApprovalStatus(account) !== "Rejected")
          );
        }
      )
      .sort(
        (a, b) =>
          String(
            a.name || ""
          ).localeCompare(
            String(
              b.name || ""
            )
          )
      );


  function changeCollegeFilter(value) {
    setSelectedCollege(value);
    setSelectedProgram(
      "All Programs"
    );
    closeProfile();
  }


  function displayRole(role) {

    return systemRoleLabel(
      role
    );
  }


  async function approveAccount(account) {
    if (!isSuperAdmin || !account?.id || approvingAccountId || rejectingAccountId || accountApprovalStatus(account) !== "Pending approval" || account.emailVerified !== true) return;
    const confirmed = window.confirm(`Approve ${account.name || "this account"} as ${displayRole(account.role)}?`);
    if (!confirmed) return;
    setApprovingAccountId(account.id);
    setApprovalMessage("");
    setApprovalError("");
    try {
      const result = await approveMindTrackAccount(account.id);
      if (!result) return;
      setLocallyApprovedIds(current => [...new Set([...current, String(account.id)])]);
      setApprovalMessage(`${account.name || "Account"} is now approved. If this is a counselor, their directory entry is active. ${result.notificationStatus === "queued" ? "Automatic approval email queued for delivery." : result.notificationStatus === "already-queued" ? "Approval email already recorded." : "No approval email was queued."}`);
    } catch (error) {
      console.error("Unable to approve account:", error);
      setApprovalError(error?.message || "Unable to approve the account.");
      window.dispatchEvent(new Event("mindtrack:profiles-changed"));
    } finally {
      setApprovingAccountId("");
    }
  }

  async function rejectAccount(account) {
    if (!isSuperAdmin || !account?.id || approvingAccountId || rejectingAccountId) return;
    if (accountApprovalStatus(account) !== "Pending approval") return;
    if (!window.confirm(`Reject registration for ${account.name || "this account"}? The account will be removed from both admin lists, and an automatic email will ask the user to register again. The audit record is retained.`)) return;
    setRejectingAccountId(account.id);
    setApprovalMessage(""); setApprovalError("");
    try {
      const result = await rejectMindTrackAccount(account.id);
      setLocallyRejectedProfiles(current => [...new Set([...current, String(account.id)])]);
      if (String(selected?.id) === String(account.id)) closeProfile();
      setApprovalMessage(`${account.name || "Account"} rejected and removed from both admin lists. ${result.notificationStatus === "queued" ? "Automatic rejection email queued for delivery." : "No eligible institutional email; notification not queued."} The user may register again.`);
    } catch (error) {
      setApprovalError(error?.message || "Could not reject the account.");
      window.dispatchEvent(new Event("mindtrack:profiles-changed"));
    }
    finally { setRejectingAccountId(""); }
  }

  async function openProfileTransfer(account, counselingProfileState, targetCounselor, linkedConsultation = null) {
    if (transferInFlightV37.current || currentUser.role !== "counselor" || !account?.id || !targetCounselor?.id) return;
    if (account.transferActive === true || counselingProfileState?.transferActive === true) {
      alert("This student has already completed a one-time counselor transfer.");
      return;
    }
    if (targetCounselor.id === currentUser.id) {
      alert("Choose another active Guidance Counselor.");
      return;
    }
    const reason = window.prompt(`Why transfer ${account.name || "this student"} to ${targetCounselor.name || "the receiving counselor"}?`);
    if (reason === null) return;
    if (!window.confirm("Request this one-time counselor transfer? The receiving counselor must approve it first.")) return;
    transferInFlightV37.current = true;
    try {
      await submitOneTimeCounselorTransfer(
        account.id, targetCounselor.id, reason,
        linkedConsultation?.id || null
      );
      setTransferSuccessV37(true);
    } catch (error) {
      console.error("Firebase profile transfer request failed:", error);
      alert(error?.message || "Unable to request the counselor transfer.");
    } finally { transferInFlightV37.current = false; }
  }

  return (

    <>

      <PageTitle
        title="User Profiles"
        subtitle={
          isSuperAdmin
            ? "Filter users by college/office, program, and transfer status, then open the complete user profile."
            : `View your currently assigned students, including cross-college transfers, and read-only past transfer records.`
        }
      />




      <section className="panel profile-filter-panel">

        <div className="profile-filter-heading">
          <div>
            <h2>Find Users</h2>
            <p>
              Use the filters below to narrow the user list.
            </p>
          </div>

          <span className="profile-result-count">
            {visibleUsers.length} result{visibleUsers.length === 1 ? "" : "s"}
          </span>
        </div>


        {isSuperAdmin && <AccountAutoRefreshLabelV27 />}
        <div className="profile-filter-grid transfer-profile-filter-grid">

          {isSuperAdmin && (
            <label>
              College / Office
              <select
                value={selectedCollege}
                onChange={
                  event =>
                    changeCollegeFilter(
                      event.target.value
                    )
                }
              >
                <option>All Colleges / Offices</option>
                {collegeOptions.map(
                  college => (
                    <option key={college} value={college}>
                      {college}
                    </option>
                  )
                )}
              </select>
            </label>
          )}


          <label>
            Program
            <select
              value={selectedProgram}
              onChange={
                event =>
                  setSelectedProgram(
                    event.target.value
                  )
              }
            >
              <option>All Programs</option>
              {programOptions.map(
                program => (
                  <option key={program} value={program}>
                    {program}
                  </option>
                )
              )}
            </select>
          </label>


          <label>
            Transfer Status
            <select
              value={selectedTransferStatus}
              onChange={
                event =>
                  setSelectedTransferStatus(
                    event.target.value
                  )
              }
            >
              <option>All Users</option>
              <option>Transferred</option>
              <option>Not Transferred</option>
            </select>
          </label>

        </div>

      </section>


      {isSuperAdmin && <AccountIntegrityNoticeV24 issues={profileRows.accountIssues} />}
      {isSuperAdmin && approvalMessage && <div className="success-box profile-approval-notice">{approvalMessage}</div>}
      {isSuperAdmin && approvalError && <div className="error-box profile-approval-notice">{approvalError}</div>}

      <section className="panel">

        <div className="user-list-heading">
          <div>
            <h2>User List</h2>
            <p>
              {isSuperAdmin ? "A Transferred indicator is shown for accounts accessible through an approved counselor transfer." : "Only students registered in your college and assigned to you are listed."}
            </p>
          </div>
        </div>


        {loadingUsers
          ? <Empty text="Loading user profiles..." />
          : usersError
            ? <div className="error-box">{usersError}</div>
            : visibleUsers.length === 0
              ? <Empty text="No users match the selected filters." />
              : (
                <ul className="mt27-account-list" aria-label="User profiles">
                  {visibleUsers.map(account => (
                    <li className="mt27-account-row" key={account.id}>
                      <AccountListIdentityV27 account={account} roleLabel={displayRole(account.role)} status={accountApprovalStatus(account)} showApproval={isSuperAdmin} transferred={isTransferredAccount(account)} program={account.role === "student" ? account.program || "Not provided" : "—"} />
                      <div className="mt27-account-actions">
                        <button type="button" className="mt27-view-profile" onClick={() => { closingProfileIdV19Ref.current = ""; setSelected({ ...account, approvalStatus: accountApprovalStatus(account) }); navigate(screenRouteWithParams(location, { profile: account.id }), { replace: true, state: null }); }}>
                          <AccountViewIconV27 /> View Profile
                        </button>
                        {isSuperAdmin && accountApprovalStatus(account) === "Pending approval" && (
                          <div className="mt27-account-action-pair">
                            <button type="button" className="text-button admin-user-profile-approve-action" aria-label="Approve Account" disabled={Boolean(approvingAccountId || rejectingAccountId) || account.emailVerified !== true} title={account.emailVerified !== true ? "The applicant must verify their institutional email first." : "Approve this account"} onClick={() => void approveAccount(account)}>{approvingAccountId === account.id ? "Approving…" : "Approve"}</button>
                            <button type="button" className="text-button admin-user-profile-reject-action" aria-label="Reject Account" disabled={Boolean(approvingAccountId || rejectingAccountId)} onClick={() => void rejectAccount(account)}>{rejectingAccountId === account.id ? "Rejecting…" : "Reject"}</button>
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

      </section>


      {selected && (
        <UserProfileFullScreen
          key={selected.id}
          profile={isSuperAdmin ? (users.find(account => account.id === selected.id) || selected) : selected}
          currentUser={currentUser}
          onClose={closeProfile}
          onTransferUser={
            currentUser.role ===
              "counselor"
              ? openProfileTransfer
              : null
          }
          transferCounselors={
            profileTransferCounselors
          }
        />
      )}
      {transferSuccessV37 && <TransferSuccessDialog onDismiss={() => setTransferSuccessV37(false)} />}

    </>
  );
}


// ======================================================
// USER NOTIFICATIONS
// ======================================================

function Notifications() {

  const { user } =
    useAuth();


  if (
    !generalUserRole(
      user.role
    ) &&
    user.role !==
      "counselor"
  ) {

    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }


  return (
    <UserNotificationsContent
      user={user}
    />
  );
}


function UserNotificationsContent({ user }) {
  const navigate = useNavigate();
  const allRows = useRows("notifications", { ownerId: user.id });
  const [isMutating, setIsMutating] = useState(false);

  // The useRows hook reads only active notifications for this user.
  // Firebase Firestore Security Rules independently enforces the owner restriction.
  const rows = allRows;
  const unreadRows = rows.filter((row) => !row.read);
  const readCount = rows.length - unreadRows.length;

  // Older notifications may lack sourceType; recognize counselor transfer titles too.
  const isTransferNotification = (row) =>
    row.sourceType === "transfer" ||
    (user.role === "counselor" && /\bcounselor transfer\b/i.test(String(row.title || "")));

  async function openNotification(
    row
  ) {

    try {

      if (!row.read) {

        await markNotificationRead(row.id);
      }

    } catch (error) {

      console.error(
        "Unable to mark notification as read:",
        error
      );
    }


    if (user.role === "counselor" && row.sourceType === "schedule") {
      const date = scheduleDateFromSearch(new URLSearchParams({date: row.appointmentDate || ""}).toString());
      navigate(date ? `/schedule?date=${date}` : "/schedule");
      return;
    }
    if (user.role === "student" && row.sourceType === "walkin") {
      const target = await resolveWalkInNotificationTarget(row, () => api("/student/walkin/sync", { method: "POST" }));
      navigate(target, { state: { fromNotification: true } });
      return;
    }
    const consultationId = row.consultationId || (row.sourceType === "consultation" ? row.sourceId : "");
    if (row.sourceType === "consultation" || consultationId || /counseling (request|session)/i.test(String(row.title || "")) || ["/counseling", "/consultations"].includes(row.targetPath)) {
      navigate(
        user.role === "counselor" ? "/counseling-requests" : "/consultations",
        {
          state: {
            requestId: consultationId,
            fromNotification: true
          }
        }
      );
      return;
    }


    if (
      row.sourceType ===
        "assessment" &&
      row.sourceId
    ) {

      // Counselors review assigned assessments in Cases, not the student Monitoring Results page.
      if (user.role === "counselor") {
        navigate(`/cases?case=${encodeURIComponent(row.sourceId)}`);
        return;
      }

      navigate(
        "/results",
        {
          state: {
            assessmentId:
              row.sourceId,

            fromNotification:
              true
          }
        }
      );

      return;
    }


    // Staff referral notifications must open My Referral Updates, not the
    // default new-referral slip. The staff's own records are server-filtered.
    if (REFERRAL_USER_ROLE_VALUES.includes(user.role) && (
      row.sourceType === "referral" ||
      /referral/i.test(String(row.title || "")) ||
      /referral/i.test(String(row.targetPath || ""))
    )) {
      navigate("/referrals?tab=updates");
      return;
    }

    if (isTransferNotification(row)) {
      // Counselors manage transfer requests in Transfers, not Dashboard.
      // Students retain their existing Dashboard destination.
      navigate(
        user.role === "counselor" ? "/transfers" : "/dashboard",
        {
          state: {
            transferRequestId: row.sourceId || row.transferRequestId || "",
            fromNotification: true
          }
        }
      );
      return;
    }


    navigate(
      row.targetPath ||
      "/history"
    );
  }


  async function markAllRead() {
    if (isMutating || unreadRows.length === 0) return;
    setIsMutating(true);
    try {
      await markAllNotificationsRead();
    } catch (error) {
      console.error("Unable to mark all notifications as read:", error);
      alert(error?.message || "Unable to mark all notifications as read.");
    } finally {
      setIsMutating(false);
    }
  }

  async function clearOne(row) {
    if (isMutating || !row?.id) return;
    setIsMutating(true);
    try {
      await clearNotification(row.id);
    } catch (error) {
      console.error("Unable to clear notification:", error);
      alert(error?.message || "Unable to clear the notification.");
    } finally {
      setIsMutating(false);
    }
  }

  async function clearRead() {
    if (isMutating || readCount === 0) return;
    setIsMutating(true);
    try {
      await clearReadNotifications();
    } catch (error) {
      console.error("Unable to clear read notifications:", error);
      alert(error?.message || "Unable to clear read notifications.");
    } finally {
      setIsMutating(false);
    }
  }

  async function clearAll() {
    if (isMutating || rows.length === 0) return;
    if (!window.confirm(
      "Clear all notifications from your list? This cannot be undone. " +
      "Your assessments and counseling records will not be affected."
    )) return;

    setIsMutating(true);
    try {
      await clearAllNotifications();
    } catch (error) {
      console.error("Unable to clear all notifications:", error);
      alert(error?.message || "Unable to clear all notifications.");
    } finally {
      setIsMutating(false);
    }
  }

  if (allRows.loading) {
    return (
      <>
        <PageTitle title="Notifications" subtitle="Updates from your MindTrack activity." />
        <section className="panel" style={{ width: "100%", maxWidth: 950, boxSizing: "border-box", margin: "0 auto" }}>
          <Empty text="Loading notifications..." />
        </section>
      </>
    );
  }

  if (allRows.error) {
    return (
      <>
        <PageTitle title="Notifications" subtitle="Updates from your MindTrack activity." />
        <div className="error-box" style={{ width: "100%", maxWidth: 950, boxSizing: "border-box", margin: "0 auto" }}>
          {allRows.error}
        </div>
      </>
    );
  }

  return (
    <>
      <PageTitle
        title="Notifications"
        subtitle={
          user.role === "counselor"
            ? "Updates about counselor transfers and other MindTrack activity."
            : REFERRAL_USER_ROLE_VALUES.includes(user.role)
              ? "Updates about referrals you submitted and their progress."
              : "Updates about your assessments, counseling requests, and counselor transfers."
        }
      />

      <section
        className="panel notification-panel"
        style={{ width: "100%", maxWidth: 950, boxSizing: "border-box", margin: "0 auto" }}
      >
        <div className="notification-panel-heading" style={{ gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2>Your Notifications</h2>
            <p>{unreadRows.length} unread notification{unreadRows.length === 1 ? "" : "s"}</p>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 8 }}>
            {unreadRows.length > 0 && (
              <button
                type="button"
                className="secondary-button"
                onClick={markAllRead}
                disabled={isMutating}
              >
                Mark all as read
              </button>
            )}
            {readCount > 0 && (
              <button
                type="button"
                className="secondary-button"
                onClick={clearRead}
                disabled={isMutating}
              >
                Clear read
              </button>
            )}
            {rows.length > 0 && (
              <button
                type="button"
                className="secondary-button"
                onClick={clearAll}
                disabled={isMutating}
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {rows.length === 0 ? (
          <Empty text="No notifications yet." />
        ) : (
          <div className="notification-list">
            {rows.map((row) => (
              // Separate sibling buttons avoid invalid nested buttons.
              <div
                key={row.id}
                style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}
              >
                <button
                  type="button"
                  className={row.read ? "notification-card" : "notification-card unread"}
                  onClick={() => openNotification(row)}
                  style={{ flex: "1 1 auto", minWidth: 0 }}
                >
                  <div className="notification-icon">
                    <Bell size={19} />
                  </div>
                  <div className="notification-content">
                    <div className="notification-title-row">
                      <strong>{row.title || "MindTrack update"}</strong>
                      {!row.read && (
                        <span className="notification-unread-label">New</span>
                      )}
                    </div>
                    <p>
                      {user.role === "counselor" && isTransferNotification(row)
                        ? String(row.message || "You have a new system update.").replace(
                            /Open Dashboard to review.?/gi,
                            "Open Transfers to review."
                          )
                        : (row.message || "You have a new system update.")}
                    </p>
                    <div className="notification-meta-row">
                      <small>{formatRecordDateTime(row.createdAt)}</small>
                      <span className="notification-open-link">View update</span>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  style={{ flexShrink: 0, padding: "10px 12px" }}
                  disabled={isMutating}
                  onClick={() => clearOne(row)}
                  aria-label={`Clear notification: ${row.title || "MindTrack update"}`}
                  title="Clear this notification"
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}


// ======================================================
// USER MENTAL HEALTH MONITORING
// ======================================================

function Monitoring() {

  const { user } =
    useAuth();


  if (
    !generalUserRole(
      user.role
    )
  ) {

    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }


  // Teaching / Non-teaching users track referrals inside their Referrals page.
  if (REFERRAL_USER_ROLE_VALUES.includes(user.role)) {
    return <Navigate to="/referrals" replace />;
  }

  return (
    <UserMonitoringContent
      user={user}
    />
  );
}


// ======================================================
// SHARED REFERRAL STATUS NORMALIZATION
// ======================================================
// Teaching / Non-teaching users track their referrals inside Referrals.
// Firestore Security Rules still enforce role-scoped access.
function staffReferralStatus(row) {
  const raw = String(row?.status || "Received").trim();
  const key = raw.toLowerCase();
  if (key === "pending" || key === "received") return "Received";
  if (["under review", "in progress", "contacted"].includes(key)) return "Contacted";
  if (key === "completed") return "Completed";
  return raw;
}

function AssessmentInstrumentSeverities({ row }) {
  const result = row?.instrumentSeverities || {};
  return <div className="monitoring-status-grid" aria-label="Individual screening tool results">
    {[["WHO-5", "who5"], ["PHQ-9", "phq9"], ["GAD-7", "gad7"], ["DASS-21 Depression", "depression"], ["DASS-21 Anxiety", "anxiety"], ["DASS-21 Stress", "stress"]].map(([label, key]) => (
      <div className="monitoring-status-item" key={key}><span>{label}</span><strong>{result[key] || "Not available"}</strong></div>
    ))}
  </div>;
}

function UserMonitoringContent({
  user
}) {

  const navigate =
    useNavigate();


  const location =
    useLocation();


  const assessments =
    useRows(
      "assessmentUserViews",
      {
        ownerId:
          user.id
      }
    );


  const requestedAssessmentId =
    location.state
      ?.assessmentId ||
    "";


  function summaryDateValue(
    row
  ) {

    const date =
      recordDateObject(
        row.createdAt
      );


    return date
      ? date.getTime()
      : 0;
  }


  const reviewedAssessments =
    [...assessments]
      .filter(
        isCounselorReviewedAssessment
      )
      .sort(
        (
          a,
          b
        ) =>
          summaryDateValue(
            b
          ) -
          summaryDateValue(
            a
          )
      );


  const pendingAssessments =
    [...assessments]
      .filter(
        row =>
          !isCounselorReviewedAssessment(
            row
          )
      )
      .sort(
        (
          a,
          b
        ) =>
          summaryDateValue(
            b
          ) -
          summaryDateValue(
            a
          )
      );


  const latest =
    reviewedAssessments[0] ||
    null;


  const previous =
    reviewedAssessments[1] ||
    null;


  function priorityRank(
    priority
  ) {

    const ranks = {
      "Minimal / none":
        1,

      Mild:
        2,

      Moderate:
        3,

      "Moderately severe":
        4,

      Severe:
        5,

      "Extremely Severe":
        6
    };


    return ranks[
      priority
    ] ||
    0;
  }


  function priorityTrend(
    current,
    earlier
  ) {

    if (
      !current ||
      !earlier
    ) {

      return {
        key:
          "insufficient",

        label:
          "Not enough reviewed assessments",

        summary:
          "At least two counselor-reviewed assessments are needed to show an assessment-severity trend."
      };
    }


    const currentRank =
      priorityRank(
        current.priority
      );


    const earlierRank =
      priorityRank(
        earlier.priority
      );


    if (
      !currentRank ||
      !earlierRank
    ) {

      return {
        key:
          "insufficient",

        label:
          "Not enough comparable records",

        summary:
          "The available reviewed assessments do not contain enough assessment-severity information for comparison."
      };
    }


    if (
      currentRank <
      earlierRank
    ) {

      return {
        key:
          "improving",

        label:
          "Lower assessment severity",

        summary:
          "The latest counselor-reviewed assessment has a lower standardized assessment severity than the previous reviewed assessment."
      };
    }


    if (
      currentRank >
      earlierRank
    ) {

      return {
        key:
          "worsening",

        label:
          "Higher assessment severity",

        summary:
          "The latest counselor-reviewed assessment has a higher standardized assessment severity than the previous reviewed assessment."
      };
    }


    return {
      key:
        "stable",

      label:
        "Same assessment severity",

      summary:
        "The latest and previous counselor-reviewed assessments have the same standardized assessment severity."
    };
  }


  const trend =
    priorityTrend(
      latest,
      previous
    );

  // Phase 9: user-safe, counselor-reviewed monitoring history.
  // Never query or render raw assessment scores/answers on this page.
  const reviewedSeverityHistory = reviewedAssessments
    .filter(row => priorityRank(row.priority) > 0)
    .slice(0, 8)
    .reverse();

  const comparableHistoryCount = reviewedSeverityHistory.length;



  const notificationAssessment =
    requestedAssessmentId
      ? assessments.find(
          row =>
            row.id ===
              requestedAssessmentId ||
            row.assessmentId ===
              requestedAssessmentId
        )
      : null;


  useEffect(
    () => {

      if (
        !requestedAssessmentId ||
        !notificationAssessment
      ) {

        return undefined;
      }


      const timer =
        window.setTimeout(
          () => {

            const element =
              document.getElementById(
                `monitoring-assessment-${requestedAssessmentId}`
              );


            element?.scrollIntoView({
              behavior:
                "smooth",

              block:
                "center"
            });
          },
          160
        );


      return () =>
        window.clearTimeout(
          timer
        );

    },
    [
      requestedAssessmentId,
      notificationAssessment
    ]
  );


  if (
    assessments.loading
  ) {

    return (
      <>

        <PageTitle
          title="Monitoring Results"
          subtitle="Your Monitoring Results page shows counselor-reviewed assessment status and severity. Detailed scores remain private to authorized Guidance Counselors."
        />


        <section className="panel">

          <Empty
            text="Loading assessment results..."
          />

        </section>

      </>
    );
  }


  if (
    assessments.error
  ) {

    return (
      <>

        <PageTitle
          title="Monitoring Results"
          subtitle="Your Monitoring Results page shows counselor-reviewed assessment status and severity. Detailed scores remain private to authorized Guidance Counselors."
        />


        <div className="error-box">
          {assessments.error}
        </div>

      </>
    );
  }


  return (

    <>

      <PageTitle
        title="Monitoring Results"
        subtitle="Your Monitoring Results page shows counselor-reviewed status, severity, date taken, and the screening tools used. Detailed WHO-5, PHQ-9, GAD-7, and DASS-21 scores remain counselor-only."
      />


      {assessments.length ===
        0

        ? (

          <section className="panel monitoring-empty-panel">

            <Activity
              size={42}
            />


            <h2>
              No assessment data yet
            </h2>


            <p>
              There is no assessment result because you have not submitted an assessment yet.
              Complete a psychological assessment first. Your assigned Guidance Counselor
              must review it before a reviewed assessment severity appears. A trend requires
              at least two counselor-reviewed assessments. Detailed scores stay private.
            </p>


            <button
              type="button"
              className="primary-button"
              onClick={
                () =>
                  navigate(
                    "/assessment"
                  )
              }
            >
              Take an assessment
            </button>

          </section>

        )

        : !latest

          ? (

            <section className="panel monitoring-review-gate">

              <Activity
                size={42}
              />


              <h2>
                Awaiting counselor review
              </h2>


              <p>
                You have submitted an assessment, but MindTrack will not show
                a reviewed result until a Guidance Counselor reviews
                the case. This is why the result summary and trend do not have
                reviewed results yet. A trend also needs two reviewed assessments.
              </p>


              <div className="notice">
                Detailed assessment scores are not displayed to users.
                They remain available only to authorized Guidance Counselors
                and Super Admin for case review.
              </div>


              <span className="monitoring-pending-count">
                {
                  pendingAssessments.length
                }
                {" "}
                assessment
                {
                  pendingAssessments.length ===
                    1
                    ? ""
                    : "s"
                }
                {" "}
                awaiting counselor review
              </span>

            </section>

          )

          : (

            <>

              {notificationAssessment && (

                <section className="monitoring-notification-banner">
                  You opened Results from an assessment notification.
                  The information shown below contains only user-visible
                  reviewed result details, not assessment scores.
                </section>

              )}


              <section
                className={
                  `panel monitoring-trend-panel ${trend.key}`
                }
              >

                <div className="monitoring-trend-header">

                  <div>

                    <span className="monitoring-kicker">
                      Assessment Result Trend
                    </span>

                    <h2>
                      {
                        trend.label
                      }
                    </h2>

                  </div>


                  <Activity
                    size={28}
                  />

                </div>


                <p>
                  {
                    trend.summary
                  }
                </p>


                {previous && (

                  <small>
                    Compared with the previous counselor-reviewed assessment
                    from
                    {" "}
                    {
                      formatRecordDateTime(
                        previous.createdAt
                      )
                    }.
                  </small>

                )}


                <div className="notice monitoring-trend-note">
                  This comparison uses only the counselor-reviewed assessment
                  severity category. Numerical assessment scores are not
                  displayed to the user.
                </div>

              </section>


              <section className="panel" aria-label="Reviewed assessment results history">
                <h2>Reviewed Assessment Results</h2>
                <p>
                  This chart shows up to eight counselor-reviewed assessment
                  severity labels in chronological order. It does not display
                  questionnaire scores, answers, or a clinical diagnosis.
                </p>
                {comparableHistoryCount < 2 ? (
                  <div className="notice">
                    At least two reviewed records with recognized severity labels
                    are needed to show a history comparison.
                  </div>
                ) : (
                  <div className="phase9-severity-history" role="list" aria-label="Assessment severity by assessment date">
                    {reviewedSeverityHistory.map((row, index) => (
                      <div className="phase9-severity-item" role="listitem" key={row.assessmentId || row.id || index}>
                        <span className="phase9-severity-date">
                          {formatRecordDateTime(row.createdAt)}
                        </span>
                        <div className="phase9-severity-track" aria-hidden="true">
                          <div
                            className="phase9-severity-fill"
                            style={{ width: `${(priorityRank(row.priority) / 6) * 100}%` }}
                          />
                        </div>
                        <strong>{row.priority}</strong>
                      </div>
                    ))}
                  </div>
                )}
                <p className="phase9-history-note">
                  Severity labels are ordinal categories, not equal-interval
                  measurements. Changes in screening results do not establish
                  a diagnosis or replace a counselor's evaluation.
                </p>
              </section>

              <section
                id={
                  `monitoring-assessment-${latest.assessmentId || latest.id}`
                }
                className={
                  `panel monitoring-summary-panel ${
                    assessmentPriorityOutlineClassName(
                      latest.priority
                    )
                  }`
                }
              >

                <div className="monitoring-summary-header">

                  <div>

                    <span className="monitoring-kicker">
                      Current Reviewed Result
                    </span>


                    <h2>
                      Summary test result
                    </h2>


                    <p>
                      Assessment taken:
                      {" "}
                      {
                        formatRecordDateTime(
                          latest.createdAt
                        )
                      }
                    </p>

                  </div>


                  <span
                    className={
                      priorityClassName(
                        latest.priority
                      )
                    }
                  >
                    {
                      latest.priority ||
                      "No severity"
                    }
                  </span>

                </div>


                <div className="monitoring-status-grid">

                  <div className="monitoring-status-item">

                    <span>
                      Counselor Review Status
                    </span>

                    <strong>
                      {
                        assessmentCaseStatusDisplayLabel(
                          latest.status
                        )
                      }
                    </strong>

                  </div>


                  <div className="monitoring-status-item">

                    <span>
                      Reviewed By
                    </span>

                    <strong>
                      {
                        latest.reviewedByName ||
                        "Guidance Counselor"
                      }
                    </strong>

                  </div>


                  <div className="monitoring-status-item">
                    <span>Date Taken</span>
                    <strong>{formatRecordDateTime(latest.createdAt)}</strong>
                  </div>


                  <div className="monitoring-status-item">
                    <span>Assessment Tools Used</span>
                    <strong>
                      {(latest.instrumentTitles?.length
                        ? latest.instrumentTitles
                        : [WHO5_TITLE, PHQ9_TITLE, GAD7_TITLE, DASS21_TITLE]
                      ).join(", ")}
                    </strong>
                  </div>

                </div>


                <AssessmentInstrumentSeverities row={latest} />
                <p className="field-helper-text">Screening results are not diagnoses. WHO-5 uses a well-being cut-off, not a severity scale.</p>

                {latest.recommendation && (

                  <div className="monitoring-counselor-note">

                    <strong>
                      Counselor Recommendation
                    </strong>

                    <p>
                      {
                        latest.recommendation
                      }
                    </p>

                  </div>

                )}


                {latest.counselorRemarks && (

                  <div className="monitoring-counselor-note">

                    <strong>
                      Counselor Remark
                    </strong>

                    <p>
                      {
                        latest.counselorRemarks
                      }
                    </p>

                  </div>

                )}


                <div className="notice monitoring-score-privacy-note">
                  Your detailed WHO-5, PHQ-9, GAD-7, and DASS-21 scores are
                  intentionally hidden on the user side. Authorized Guidance
                  Counselors and Super Admin can review the detailed screening
                  results when managing your assessment case.
                </div>

              </section>


              <section className="panel monitoring-history-panel">

                <div className="monitoring-history-heading">

                  <div>

                    <span className="monitoring-kicker">
                      Assessment History
                    </span>

                    <h2>
                      Reviewed Assessment History
                    </h2>

                    <p>
                      Review status and assessment severity are shown from
                      newest to oldest. Detailed assessment scores remain
                      counselor-only.
                    </p>

                  </div>


                  <Activity
                    size={26}
                    aria-hidden="true"
                  />

                </div>


                <div className="monitoring-history-list">

                  {reviewedAssessments.map(
                    row => (

                      <article
                        key={
                          row.id
                        }
                        id={
                          `monitoring-assessment-${row.assessmentId || row.id}`
                        }
                        className={
                          `monitoring-history-item ${
                            assessmentPriorityOutlineClassName(
                              row.priority
                            )
                          }`
                        }
                      >

                        <div>

                          <strong>
                            {
                              formatRecordDateTime(
                                row.createdAt
                              )
                            }
                          </strong>

                          <span>
                            {
                              assessmentCaseStatusDisplayLabel(
                                row.status
                              )
                            }
                          </span>

                        </div>


                        <AssessmentInstrumentSeverities row={row} />

                        <span
                          className={
                            priorityClassName(
                              row.priority
                            )
                          }
                        >
                          {
                            row.priority ||
                            "No severity"
                          }
                        </span>

                      </article>

                    )
                  )}

                </div>

              </section>


              {pendingAssessments.length >
                0 && (

                <section className="panel monitoring-pending-panel">

                  <h2>
                    Awaiting Counselor Review
                  </h2>


                  <p>
                    These assessments are waiting for Guidance Counselor
                    review. Their detailed scores are not shown on the user
                    side.
                  </p>


                  <div className="monitoring-pending-list">

                    {pendingAssessments.map(
                      row => (

                        <div
                          key={
                            row.id
                          }
                          id={
                            `monitoring-assessment-${row.assessmentId || row.id}`
                          }
                          className="monitoring-pending-item"
                        >

                          <strong>
                            {
                              formatRecordDateTime(
                                row.createdAt
                              )
                            }
                          </strong>

                          <span>
                            Awaiting counselor review
                          </span>

                        </div>

                      )
                    )}

                  </div>

                </section>

              )}

            </>

          )
      }

    </>

  );
}


// ======================================================
// HISTORY
// ======================================================

function History() {
  const { user } = useAuth();
  if (REFERRAL_USER_ROLE_VALUES.includes(String(user?.role || "").toLowerCase())) {
    return <StaffReferralHistory user={user} />;
  }
  return <StudentHistory user={user} />;
}

// Teaching and Non-teaching history is referral history, not assessment history.
// Only the signed-in referrer's rows are returned by the secured Firestore query.
function StaffReferralHistory({ user }) {
  const navigate = useNavigate();
  const referrals = useRows("referrals", { ownerId: user.id });
  const own = [...referrals]
    .filter(row => String(row.referrerId || row.ownerId || "") === String(user.id))
    .sort((a, b) => (recordDateObject(b.createdAt)?.getTime() || 0) -
      (recordDateObject(a.createdAt)?.getTime() || 0));

  return (
    <>
      <PageTitle
        title="Referral History"
        subtitle="Your submitted guidance referrals and their latest recorded status."
      />
      <section className="panel">
        <div className="user-list-heading">
          <div>
            <h2>My Referral Records</h2>
            <p>Only referrals submitted using your account are listed.</p>
          </div>
          <button type="button" className="secondary-button" onClick={() => navigate("/referrals?tab=updates")}>
            View referral updates
          </button>
        </div>
        {referrals.loading ? (
          <Empty text="Loading referral history..." />
        ) : referrals.error ? (
          <div className="error-box" role="alert">Unable to load referral history: {referrals.error}</div>
        ) : own.length === 0 ? (
          <Empty text="No referral history yet. Submit a referral to start your history." />
        ) : (
          <div className="table-wrap referral-list-table-wrap">
            <table className="referral-list-table">
              <thead>
                <tr>
                  <th>Date Submitted</th>
                  <th>Referred Person</th>
                  <th>College / Office</th>
                  <th>Program</th>
                  <th>Urgency</th>
                  <th>Current Status</th>
                  <th>Assigned Counselor</th>
                </tr>
              </thead>
              <tbody>
                {own.map(row => (
                  <tr key={row.id}>
                    <td>{formatRecordDateTime(row.createdAt)}</td>
                    <td><strong>{row.personName || "Referred person"}</strong></td>
                    <td>{row.department || "Not provided"}</td>
                    <td>{row.program || (row.personType === "Student" ? "Not provided" : "N/A")}</td>
                    <td>{row.urgency || "Routine"}</td>
                    <td><span className="status">{staffReferralStatus(row)}</span></td>
                    <td>{row.assignedCounselorName || "Not assigned"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

// Session history uses the authorized, student-safe Firestore service.
// Never request private counseling notes from the student interface.
function StudentCounselingSessionHistory({ consultationId, consultation }) {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    listCaseSessions(consultationId)
      .then(data => { if (active) setSessions(Array.isArray(data) ? data : []); })
      .catch(err => { if (active) setError(err?.message || "Unable to load counseling sessions."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [consultationId, refresh]);

  // Refresh follow-up sessions across devices, including newly created sessions.
  // Only the student-safe listCaseSessions service is used.
  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") setRefresh(value => value + 1);
    };
    const interval = window.setInterval(refreshWhenVisible, 30000);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("mindtrack:counseling-changed", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("mindtrack:counseling-changed", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  return (
    <div className="mt34-session-history" style={{ marginTop: 14, borderTop: "1px solid #dce4f1", paddingTop: 12 }}>
      <div className="mt34-session-heading" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <strong>Counseling Session History</strong>
        <button type="button" className="secondary-button" style={{ padding: "6px 12px", borderRadius: 9 }}
          onClick={() => setRefresh(value => value + 1)} disabled={loading}>Refresh</button>
      </div>
      {loading ? <p>Loading sessions...</p> : error ? (
        <p role="alert" className="notice">Session history unavailable: {error}</p>
      ) : (
        <div className="mt34-session-list" style={{ display: "grid", gap: 10, marginTop: 10 }}>
          <div className="mt34-session-card" style={{ border: "1px solid #dce4f1", borderRadius: 10, padding: 12 }}>
            <strong>Session 1 — Initial Counseling</strong>
            <p style={{ margin: "6px 0" }}>
              {consultation?.date || "Date not set"} · {consultation?.time || "Time not set"}
            </p>
            <p style={{ margin: "6px 0" }}><strong>Recorded case status:</strong> {consultation?.status || "Not set"}</p>
            {consultation?.counselorRemarks ? (
              <p className="mt34-session-remarks" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "8px 0 0" }}>
                <strong>Counselor Remarks / Instructions:</strong> {consultation.counselorRemarks}
              </p>
            ) : (
              <p style={{ margin: "8px 0 0", opacity: 0.75 }}>No counselor remarks posted for this session yet.</p>
            )}
          </div>
          {sessions.map(session => (
            <div className="mt34-session-card" key={session.id} style={{ border: "1px solid #dce4f1", borderRadius: 10, padding: 12 }}>
              <strong>Session {session.sessionLabel || (Number.isInteger(Number(session.sessionNumber)) && Number(session.sessionNumber) >= 2 ? `1.${Number(session.sessionNumber) - 1}` : session.sessionNumber)}</strong>
              <p style={{ margin: "6px 0" }}>
                {session.date || "Date not set"} · {session.time || "Time not set"}
              </p>
              <p style={{ margin: "6px 0" }}><strong>Status:</strong> {({
                scheduled: "Scheduled for counseling",
                completed: "Completed",
                cancelled: "Cancelled",
                no_show: "No show"
              })[session.status] || session.status || "Not set"}</p>
              {(session.counselorRemarks || session.remarks) ? (
                <p className="mt34-session-remarks" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", margin: "8px 0 0" }}>
                  <strong>Counselor Remarks / Instructions:</strong> {session.counselorRemarks || session.remarks}
                </p>
              ) : (
                <p style={{ margin: "8px 0 0", opacity: 0.75 }}>No counselor remarks posted for this session yet.</p>
              )}
            </div>
          ))}
        </div>
      )}
      <small style={{ display: "block", marginTop: 8 }}>Private counseling notes are not shown here.</small>
    </div>
  );
}

function StudentHistory({ user }) {
  const walkInV19 = useStudentWalkInsV19();

  const assessments =
    useRows(
      "assessmentUserViews",
      {
        ownerId:
          user.id
      }
    );


  const consultations =
    useRows(
      "consultations",
      {
        ownerId:
          user.id
      }
    );


  // Assessment history is already migrated to Firebase.
  // Counseling history is migrated separately, so a legacy
  // consultation error must not hide the assessment records.
  const historyLoading =
    rowsAreLoading(
      assessments
    );


  const historyError =
    firstRowsError(
      assessments
    );


  if (historyLoading) {

    return (
      <>
        <PageTitle
          title="History"
          subtitle="Your own assessment and counseling request records."
        />

        <section className="panel mt34-history-panel">
          <Empty
            text="Loading assessment history..."
          />
        </section>
      </>
    );
  }


  if (historyError) {

    return (
      <>
        <PageTitle
          title="History"
          subtitle="Your own assessment and counseling request records."
        />

        <div className="error-box">
          {historyError}
        </div>
      </>
    );
  }


  return (

    <>

      <PageTitle
        title="History"
        subtitle="Your own assessment and counseling request records."
      />


      <section className="panel mt34-history-panel">

        <h2>
          Assessments
        </h2>


        {assessments.length ===
          0

          ? (

            <Empty
              text="No assessment records yet."
            />

          )

          : (

            <div className="table-wrap">

              <table>

                <thead>

                  <tr>

                    <th>
                      Date
                    </th>

                    <th>
                      Assessment Severity
                    </th>

                    <th>
                      Status
                    </th>

                    <th>
                      Counselor Remark
                    </th>

                  </tr>

                </thead>


                <tbody>

                  {[...assessments]
                    .sort(
                      (
                        a,
                        b
                      ) => {

                        const aDate =
                          recordDateObject(
                            a.createdAt
                          );


                        const bDate =
                          recordDateObject(
                            b.createdAt
                          );


                        return (
                          (bDate?.getTime() || 0) -
                          (aDate?.getTime() || 0)
                        );
                      }
                    )
                    .map(
                      row => (

                        <tr
                          key={
                            row.id
                          }
                        >

                          <td>
                            {
                              formatRecordDateTime(
                                row.createdAt
                              )
                            }
                          </td>


                          <td>

                            <span
                              className={
                                priorityClassName(
                                  row.priority
                                )
                              }
                            >
                              {
                                row.priority ||
                                "No severity"
                              }
                            </span>

                          </td>


                          <td>
                            {
                              assessmentCaseStatusDisplayLabel(
                                row.status
                              )
                            }
                          </td>


                          <td>
                            {
                              row.counselorRemarks ||
                              "No counselor remark."
                            }
                          </td>

                        </tr>

                      )
                    )
                  }

                </tbody>

              </table>

            </div>

          )
        }


        <div
          className="notice"
          style={{
            marginTop:
              "14px"
          }}
        >
          Detailed WHO-5, PHQ-9, GAD-7, and DASS-21 scores are hidden from
          the user History page and are available only to authorized Guidance
          Counselors and Super Admin.
        </div>

      </section>


      <StudentWalkInRecordsV19 state={walkInV19} mode="history" />

      <section className="panel mt34-history-panel">

        <h2>
          Counseling Requests
        </h2>


        {consultations.loading

          ? (

            <Empty
              text="Loading counseling request history..."
            />

          )

          : consultations.error

            ? (

              <div className="notice">
                Counseling request history is loaded from MindTrack MySQL.
                Your assessment history above is also available.
              </div>

            )

            : consultations.length === 0

              ? (

                <Empty
                  text="No counseling request records yet."
                />

              )

              : consultations.map(
                  row => (

                    <article
                      key={
                        row.id
                      }
                      className="record-card mt-history-card"
                      data-case-status={normalizeCounselingRequestStatus(row.status)}
                    >

                      <strong>
                        {
                          row.category
                        }
                      </strong>

                      <span className="status">
                        {
                          row.status
                        }
                      </span>

                      <p>

                        {
                          row.date
                        }

                        {" · "}

                        {
                          row.time
                        }

                      </p>

                      <StudentCounselingSessionHistory consultationId={row.id} consultation={row} />

                    </article>

                  )
                )
        }

      </section>

    </>

  );
}


// ======================================================
// CASE MANAGEMENT
// ======================================================

function Cases() {

  const location = useLocation();
  const navigate = useNavigate();
  const caseIdFromUrl = readScreenId(location.search, "case");
  const [assessmentResultsOnly, setAssessmentResultsOnly] = useState(false);
  const assessmentReturnRef = useRef(null);
  const closingAssessmentIdV19Ref = useRef("");

  const { user } =
    useAuth();


  const isSuperAdmin =
    user.role ===
    "super_admin";


  // Assessment Cases are now loaded through the Firebase
  // Firestore assessment queries. Security Rules apply
  // counselor / Super Admin access rules and also includes
  // users whose current counselor assignment was transferred.
  const assessmentRows =
    useRows(
      "assessments"
    );


  const rows =
    assessmentRows;


  const casesLoading =
    assessmentRows.loading;


  const casesError =
    assessmentRows.error;


  function ownerKey(
    row
  ) {

    if (row.ownerId) {
      return row.ownerId;
    }


    return [
      "legacy",
      row.ownerName || "unknown",
      row.department || "unknown",
      row.program || "unknown"
    ].join("::");
  }


  function assessmentDateValue(
    row
  ) {

    const date =
      recordDateObject(
        row.createdAt
      );


    return date
      ? date.getTime()
      : 0;
  }


  const groupedCases =
    new Map();


  rows.forEach(
    row => {

      const key =
        ownerKey(row);


      if (
        !groupedCases.has(
          key
        )
      ) {

        groupedCases.set(
          key,
          []
        );
      }


      groupedCases
        .get(key)
        .push(row);
    }
  );


  const accountCaseRows =
    Array.from(
      groupedCases.entries()
    )
      .map(
        ([
          key,
          history
        ]) => {

          const sortedHistory =
            [...history]
              .sort(
                (a, b) =>
                  assessmentDateValue(b) -
                  assessmentDateValue(a)
              );


          const latest =
            sortedHistory[0];


          return {
            ...latest,

            assessmentOwnerKey:
              key,

            assessmentCount:
              sortedHistory.length
          };
        }
      )
      .sort(
        (a, b) =>
          assessmentDateValue(b) -
          assessmentDateValue(a)
      );


  const [
    collegeFilter,
    setCollegeFilter
  ] = useState("all");


  const [
    programFilter,
    setProgramFilter
  ] = useState("all");


  const [
    priorityFilter,
    setPriorityFilter
  ] = useState("all");


  const caseCollegeOptions =
    Array.from(
      new Set(
        accountCaseRows.map(
          row =>
            counselorCollegeLabel(
              row.department
            )
        )
      )
    )
      .sort(
        (a, b) =>
          a.localeCompare(b)
      );


  const caseRowsForProgramOptions =
    accountCaseRows.filter(
      row => {

        if (
          !isSuperAdmin ||
          collegeFilter === "all"
        ) {

          return true;
        }


        return (
          counselorCollegeLabel(
            row.department
          ) ===
          collegeFilter
        );
      }
    );


  const caseProgramOptions =
    Array.from(
      new Set(
        caseRowsForProgramOptions.map(
          row =>
            counselorProgramLabel(
              row.program
            )
        )
      )
    )
      .sort(
        (a, b) =>
          a.localeCompare(b)
      );


  const filteredCaseRows =
    accountCaseRows.filter(
      row => {

        const college =
          counselorCollegeLabel(
            row.department
          );


        const program =
          counselorProgramLabel(
            row.program
          );


        const priority =
          String(
            row.priority || ""
          ).trim() ||
          "No Assessment";


        const matchesCollege =
          !isSuperAdmin ||
          collegeFilter === "all" ||
          college ===
            collegeFilter;


        const matchesProgram =
          programFilter === "all" ||
          program ===
            programFilter;


        const matchesPriority =
          isSuperAdmin ||
          priorityFilter === "all" ||
          priority ===
            priorityFilter;


        return (
          matchesCollege &&
          matchesProgram &&
          matchesPriority
        );
      }
    );


  const [
    selectedOwnerKey,
    setSelectedOwnerKey
  ] = useState("");


  const [
    selected,
    setSelected
  ] = useState(null);


  const [
    statusDraft,
    setStatusDraft
  ] = useState("");


  const [
    remarksDraft,
    setRemarksDraft
  ] = useState("");


  const [
    savingCase,
    setSavingCase
  ] = useState(false);

  const [editingFinalizedRemarks, setEditingFinalizedRemarks] = useState(false);




  const assessmentStatuses = [
    "Counseling is recommended",
    "Counseling is optional",
    "Counseling can be availed voluntarily"
  ];


  function allowedAssessmentStatuses(currentStatus) {
    return assessmentCaseStatusLabel(currentStatus) === "For review"
      ? assessmentStatuses
      : [];
  }


  const selectedHistory =
    selectedOwnerKey
      ? rows
          .filter(
            row =>
              ownerKey(row) ===
              selectedOwnerKey
          )
          .sort(
            (a, b) =>
              assessmentDateValue(b) -
              assessmentDateValue(a)
          )
      : [];


  function selectAssessmentVersion(
    row
  ) {
    closingAssessmentIdV19Ref.current = "";
    setSelectedOwnerKey(ownerKey(row));
    // URL contains an opaque record ID only; never assessment answers or notes.
    navigate(screenRouteWithParams(location, { case: row.id }), { replace: true, state: null });
    // Selection is applied by the URL synchronization effect below. A single
    // source of truth avoids reopening the preceding assessment during navigation.
  }


  function selectAssessmentAccount(
    row
  ) {

    setSelectedOwnerKey(
      row.assessmentOwnerKey ||
      ownerKey(row)
    );


    selectAssessmentVersion(
      row
    );
  }


  // A full browser refresh recreates the selected case using authorized server rows.
  // Stale or inaccessible IDs do not open a case.
  useEffect(() => {
    if (!caseIdFromUrl) { closingAssessmentIdV19Ref.current = ""; return; }
    if (closingAssessmentIdV19Ref.current === caseIdFromUrl || casesLoading || casesError || selected?.id === caseIdFromUrl) return;
    const match = rows.find(row => String(row.id) === caseIdFromUrl);
    if (match) {
      // Synchronize from the URL without navigating again (which previously
      // raced with selecting another history entry and reopened the latest).
      setSelectedOwnerKey(ownerKey(match));
      setSelected(match);
      setEditingFinalizedRemarks(false);
      const status = assessmentCaseStatusLabel(match.status);
      setStatusDraft(status === "For review" ? "" : status);
      setRemarksDraft(match.counselorRemarks || "");
    }
  }, [caseIdFromUrl, casesLoading, casesError, rows]);

  // Phase 8B: Open the existing, fully detailed assessment review
  // directly from a counseling request. The assessment service, not the
  // navigation state, remains the source of authorization.
  useEffect(() => {
    const requestedOwner = location.state?.assessmentOwnerId;
    if (!requestedOwner || assessmentRows.loading || assessmentRows.error) return;
    const matching = accountCaseRows.find(row => row.ownerId === requestedOwner);
    if (matching) {
      assessmentReturnRef.current = location.state?.returnToCounseling || (location.state?.returnToDashboard ? { returnToDashboard: true } : null);
      setAssessmentResultsOnly(true);
      selectAssessmentAccount(matching);
    }
    // Selecting a match already updates the URL and clears navigation state.
    // Avoid a second navigate() call that can race with history selection.
    if (!matching) navigate("/cases", { replace: true, state: null });
  }, [location.state?.assessmentOwnerId, assessmentRows.loading, assessmentRows.error, accountCaseRows.length]);

  function closeAssessmentReview() {
    closingAssessmentIdV19Ref.current = caseIdFromUrl || selected?.id || "";
    const returnContext = assessmentReturnRef.current;
    assessmentReturnRef.current = null;
    setAssessmentResultsOnly(false);
    setSelected(null);
    setSelectedOwnerKey("");
    if (returnContext?.returnToDashboard) {
      navigate("/dashboard", { replace: true });
    } else if (returnContext?.requestId) {
      navigate("/counseling-requests", {
        replace: true,
        state: { requestId: returnContext.requestId, requestNavigationKey: `assessment-return-${returnContext.requestId}` }
      });
    } else {
      navigate(screenRouteWithParams(location, { case: null }), { replace: true, state: null });
    }
  }


  useEffect(
    () => {

      if (!selected) {
        return undefined;
      }


      const previousOverflow =
        document.body.style.overflow;


      function closeOnEscape(
        event
      ) {

        if (
          event.key ===
          "Escape"
        ) {

          closeAssessmentReview();
        }
      }


      document.body.style.overflow =
        "hidden";


      window.addEventListener(
        "keydown",
        closeOnEscape
      );


      return () => {

        document.body.style.overflow =
          previousOverflow;


        window.removeEventListener(
          "keydown",
          closeOnEscape
        );
      };

    },

    [selected]
  );




  async function saveAssessmentUpdate() {

    if (!selected) {
      return;
    }


    if (assessmentCaseStatusLabel(selected.status) !== "For review") {
      alert("This assessment case has already been finalized. Its status cannot be changed.");
      return;
    }

    if (!statusDraft) {
      alert("Please select a status before saving the assessment case.");
      return;
    }

    if (
      !allowedAssessmentStatuses(
        selected.status
      ).includes(statusDraft)
    ) {

      alert(
        "This assessment status transition is not allowed."
      );

      return;
    }


    try {

      setSavingCase(true);


      await updateAssessmentCase({

        assessmentId:
          selected.id,

        status:
          statusDraft,

        remarks:
          remarksDraft

      });


      setSelected(
        current => ({

          ...current,

          counselorRemarks:
            remarksDraft,

          status:
            statusDraft,

          ...(user.role ===
            "counselor"
            ? {
                reviewed:
                  statusDraft !==
                  "For review",

                reviewedById:
                  user.id,

                reviewedByName:
                  user.name ||
                  "Guidance Counselor",

                reviewedByRole:
                  "counselor"
              }
            : {})

        })
      );


      alert(
        "Psychological assessment case updated successfully."
      );

    } catch (err) {

      console.error(
        "Psychological assessment case update error:",
        err
      );


      alert(
        err?.message ||
        "Unable to update the psychological assessment case."
      );

    } finally {

      setSavingCase(false);
    }
  }


  async function saveFinalizedAssessmentRemarks() {
    if (!selected || assessmentCaseStatusLabel(selected.status) === "For review") return;
    try {
      setSavingCase(true);
      await updateAssessmentCaseRemarks({ assessmentId: selected.id, remarks: remarksDraft });
      setSelected(current => current ? { ...current, counselorRemarks: remarksDraft } : current);
      setEditingFinalizedRemarks(false);
      alert("Counselor remarks updated successfully. The finalized status was not changed.");
    } catch (err) {
      console.error("Assessment remarks update error:", err);
      alert(err?.message || "Unable to update counselor remarks.");
    } finally {
      setSavingCase(false);
    }
  }


  function assessmentAnswerLabel(
    value,
    choices
  ) {

    if (
      value ===
        undefined ||
      value ===
        null
    ) {

      return "Not answered";
    }


    const matchedChoice =
      choices.find(
        choice =>
          String(
            choice.value
          ) ===
          String(
            value
          )
      );


    if (!matchedChoice) {

      return String(
        value
      );
    }


    return matchedChoice.helper
      ? `${matchedChoice.label} — ${matchedChoice.helper}`
      : matchedChoice.label;
  }


  function renderAssessmentAnswerGroup(
    title,
    questions,
    choices,
    answers
  ) {

    return (

      <section className="assessment-answer-instrument">

        <div className="assessment-answer-instrument-heading">

          <h4>
            {title}
          </h4>

          <span>
            {
              questions.filter(
                question =>
                  answers?.[
                    question.id
                  ] !==
                    undefined
              ).length
            }
            /
            {
              questions.length
            }
            {" "}
            answered
          </span>

        </div>


        <div className="assessment-answer-list">

          {questions.map(
            (
              question,
              index
            ) => (

              <article
                className="assessment-answer-item"
                key={
                  question.id
                }
              >

                <div className="assessment-answer-question">

                  <span>
                    {index + 1}
                  </span>

                  <p>
                    {question.text}
                  </p>

                </div>


                <div className="assessment-answer-response">

                  <small>
                    User's answer
                  </small>

                  <strong>
                    {
                      assessmentAnswerLabel(
                        answers?.[
                          question.id
                        ],
                        choices
                      )
                    }
                  </strong>

                </div>

              </article>

            )
          )}

        </div>

      </section>

    );
  }


  function renderAssessmentAnswers(
    row
  ) {

    if (
      user.role !==
        "counselor"
    ) {

      return null;
    }


    if (
      !row?.answers ||
      typeof row.answers !==
        "object"
    ) {

      return (

        <div className="notice assessment-answers-unavailable">
          This older assessment does not contain saved item-level answers.
          The scoring summary remains available for counselor review.
        </div>

      );
    }


    return (

      <div className="assessment-answer-review">

        <div className="assessment-answer-review-heading">

          <div>

            <span className="assessment-answer-review-kicker">
              Counselor-only
            </span>

            <h3>
              User's Psychological Assessment Answers
            </h3>

            <p>
              Review the user's selected response for every screening item.
              These item-level answers are not shown on the user side.
            </p>

          </div>

        </div>


        {
          renderAssessmentAnswerGroup(
            "WHO-5 Well-Being Index",
            who5Questions,
            who5Choices,
            row.answers
          )
        }


        {
          renderAssessmentAnswerGroup(
            "PHQ-9",
            phq9Questions,
            phq9Choices,
            row.answers
          )
        }


        <div className="assessment-answer-difficulty">

          <span>
            PHQ-9 Functional Difficulty
          </span>

          <strong>
            {
              row.instrumentResults
                ?.phq9
                ?.difficulty ||
              row.phq9Difficulty ||
              "Not provided"
            }
          </strong>

        </div>


        {
          renderAssessmentAnswerGroup(
            "GAD-7",
            gad7Questions,
            gad7Choices,
            row.answers
          )
        }


        {
          renderAssessmentAnswerGroup(
            "DASS-21",
            dass21Questions,
            dass21Choices,
            row.answers
          )
        }

      </div>

    );
  }


  function renderHistoryScores(
    row
  ) {

    if (!row.instrumentResults) {

      return (

        <div className="assessment-history-score-list">

          <span>
            Legacy score:
            {" "}
            {
              row.score ??
              "—"
            }
          </span>

        </div>

      );
    }


    const dass =
      row.instrumentResults
        ?.dass21;


    return (

      <div className="assessment-history-score-list">

        <span>
          WHO-5:
          {" "}
          {
            row.instrumentResults
              ?.who5
              ?.percentageScore ??
            "—"
          }/100
        </span>


        <span>
          PHQ-9:
          {" "}
          {
            row.instrumentResults
              ?.phq9
              ?.totalScore ??
            "—"
          }/27
        </span>


        <span>
          GAD-7:
          {" "}
          {
            row.instrumentResults
              ?.gad7
              ?.totalScore ??
            "—"
          }/21
        </span>


        {dass?.depression

          ? (

            <>

              <span>
                DASS-D:
                {" "}
                {
                  dass.depression
                    .adjustedScore
                }/42
              </span>

              <span>
                DASS-A:
                {" "}
                {
                  dass.anxiety
                    .adjustedScore
                }/42
              </span>

              <span>
                DASS-S:
                {" "}
                {
                  dass.stress
                    .adjustedScore
                }/42
              </span>

            </>

          )

          : (

            <span>
              DASS-21:
              {" "}
              {
                dass?.totalScore ??
                "—"
              }/63
            </span>

          )
        }

      </div>

    );
  }


  if (casesLoading) {

    return (
      <>
        <PageTitle
          title={
            isSuperAdmin
              ? "All Psychological Assessment Cases"
              : "Psychological Assessment Cases"
          }
          subtitle="One account is shown per user. Open Review to see the user's complete assessment history and manage individual assessment records."
        />

        <section className="panel">
          <Empty
            text="Loading assessment cases..."
          />
        </section>
      </>
    );
  }


  if (casesError) {

    return (
      <>
        <PageTitle
          title={
            isSuperAdmin
              ? "All Psychological Assessment Cases"
              : "Psychological Assessment Cases"
          }
          subtitle="One account is shown per user. Open Review to see the user's complete assessment history and manage individual assessment records."
        />

        <div className="error-box">
          {casesError}
        </div>
      </>
    );
  }


  return (

    <>

      <PageTitle

        title={
          isSuperAdmin
            ? "All Psychological Assessment Cases"
            : "Psychological Assessment Cases"
        }

        subtitle="One account is shown per user. Open Review to see the user's complete assessment history and manage individual assessment records."

      />


      <section className="panel counselor-filter-panel mt44-assessment-filter">

        <div className="counselor-filter-heading">

          <div>

            <h2>
              Filter Assessment Cases
            </h2>

            <p>
              {
                isSuperAdmin
                  ? "Filter user cases by college, program, and latest assessment severity."
                  : "Filter user cases by program and latest assessment severity."
              }
            </p>

          </div>


          <span className="counselor-filter-count">
            {
              filteredCaseRows.length
            }
            {" "}
            of
            {" "}
            {
              accountCaseRows.length
            }
            {" "}
            accounts
          </span>

        </div>


        <div
          className="counselor-filter-grid"
        >

          {isSuperAdmin && (

            <label>

              College / Office

              <select
                value={collegeFilter}
                onChange={
                  event => {

                    setCollegeFilter(
                      event.target.value
                    );

                    setProgramFilter(
                      "all"
                    );
                  }
                }
              >

                <option value="all">
                  All colleges / offices
                </option>

                {caseCollegeOptions.map(
                  college => (

                    <option
                      key={college}
                      value={college}
                    >
                      {college}
                    </option>

                  )
                )}

              </select>

            </label>

          )}


          <label>

            Program

            <select
              value={programFilter}
              onChange={
                event =>
                  setProgramFilter(
                    event.target.value
                  )
              }
            >

              <option value="all">
                All programs
              </option>

              {caseProgramOptions.map(
                program => (

                  <option
                    key={program}
                    value={program}
                  >
                    {program}
                  </option>

                )
              )}

            </select>

          </label>


          <label>

            Severity

            <select
              value={priorityFilter}
              onChange={
                event =>
                  setPriorityFilter(
                    event.target.value
                  )
              }
            >

              <option value="all">
                All severities
              </option>

              <option value="Minimal / none">
                Minimal / none
              </option>

              <option value="Mild">
                Mild
              </option>

              <option value="Moderate">
                Moderate
              </option>

              <option value="Moderately severe">
                Moderately severe
              </option>

              <option value="Severe">
                Severe
              </option>

              <option value="Extremely Severe">
                Extremely Severe
              </option>

            </select>

          </label>

        </div>

      </section>


      <section className="panel assessment-cases-list-panel">

        <h2>
          Assessment Cases
        </h2>


        <AssessmentAccountTable

          rows={
            filteredCaseRows
          }

          onSelect={
            selectAssessmentAccount
          }

          showCollege={
            isSuperAdmin
          }

        />

      </section>


      {selected && isSuperAdmin && (
        <div className="review-request-modal-backdrop" role="presentation"
          onMouseDown={event => { if (event.target === event.currentTarget) closeAssessmentReview(); }}>
          <section className="review-request-modal assessment-history-review-modal" role="dialog" aria-modal="true"
            aria-label={`Assessment scores and severity for ${selected.ownerName || "student"}`}>
            <header className="review-request-modal-header">
              <div><p className="review-request-modal-eyebrow">Psychological Assessment — Read-only</p>
                <h2>{selected.ownerName || "Student"}</h2>
                <p>Super Admin can view assessment scores and severity only. Only the assigned Guidance Counselor can update case status or remarks.</p>
              </div>
              <button type="button" className="review-request-close-button"
                onClick={(event) => { event.preventDefault(); event.stopPropagation(); closeAssessmentReview(); }}
                aria-label="Close psychological assessment review">×</button>
            </header>
            <div className="review-request-modal-body" style={{ display: "grid", gap: 14 }}>
              <section className="review-request-modal-card">
                <h3>Assessment History</h3>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {selectedHistory.map(row => (
                    <button key={row.id} type="button" className={row.id === selected.id ? "primary-button" : "secondary-button"}
                      onClick={() => selectAssessmentVersion(row)}>
                      {formatRecordDateTime(row.createdAt)}
                    </button>
                  ))}
                </div>
              </section>
              <section className="review-request-modal-card">
                <h3>Assessment Scores and Severity</h3>
                <p><strong>Severity:</strong> {selected.priority || "Not available"}</p>
                {selected.instrumentResults ? (
                  <div className="review-request-detail-grid">
                    <p><strong>WHO-5:</strong> {selected.instrumentResults.who5?.percentageScore ?? "—"}/100</p>
                    <p><strong>PHQ-9:</strong> {selected.instrumentResults.phq9?.totalScore ?? "—"}/27</p>
                    <p><strong>GAD-7:</strong> {selected.instrumentResults.gad7?.totalScore ?? "—"}/21</p>
                    <p><strong>DASS-21 Depression:</strong> {selected.instrumentResults.dass21?.depression?.adjustedScore ?? "—"}/42</p>
                    <p><strong>DASS-21 Anxiety:</strong> {selected.instrumentResults.dass21?.anxiety?.adjustedScore ?? "—"}/42</p>
                    <p><strong>DASS-21 Stress:</strong> {selected.instrumentResults.dass21?.stress?.adjustedScore ?? "—"}/42</p>
                  </div>
                ) : <p><strong>Legacy score:</strong> {selected.score ?? "Not available"}</p>}
              </section>
              <div className="review-request-modal-actions"><button type="button" className="secondary-button" onClick={closeAssessmentReview}>Close</button></div>
            </div>
          </section>
        </div>
      )}

      {selected && !isSuperAdmin && (

        <div

          className="review-request-modal-backdrop"

          role="presentation"

          onMouseDown={
            event => {

              if (
                event.target ===
                event.currentTarget
              ) {

                closeAssessmentReview();
              }
            }
          }

        >

          <section

            className={`review-request-modal assessment-history-review-modal${isSuperAdmin ? " assessment-history-admin-modal" : ""}`}

            role="dialog"

            aria-modal="true"

            aria-label={
              `Review psychological assessment history for ${
                selected.ownerName ||
                "user"
              }`
            }

          >

            <header className="review-request-modal-header">

              <div>

                <p className="review-request-modal-eyebrow">
                  Psychological Assessment Case
                </p>


                <div className="review-request-modal-title-row">

                  <h2>
                    {
                      selected.ownerName ||
                      "User"
                    }
                  </h2>


                  <span
                    className={
                      priorityClassName(
                        selected.priority
                      )
                    }
                  >

                    {
                      selected.priority ||
                      "No severity"
                    }

                  </span>

                </div>


                <p className="review-request-modal-subtitle">
                  {
                    selectedHistory.length
                  }
                  {" "}
                  assessment
                  {
                    selectedHistory.length === 1
                      ? ""
                      : "s"
                  }
                  {" "}
                  recorded for this account. {assessmentResultsOnly
                    ? "Select an assessment to view scores, tests answered, and recorded question responses. This view is read-only."
                    : "Select an assessment below to review its item-level answers, scoring summary, details, and review status."}
                </p>

              </div>


              <div className="review-request-modal-header-actions">



                <button

                  type="button"

                  className="review-request-close-button"

                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); closeAssessmentReview(); }}

                  aria-label="Close psychological assessment review"

                  title="Close"

                >
                  ×
                </button>

              </div>

            </header>


            <div className="review-request-modal-body assessment-history-review-body">

              <section className="review-request-modal-card assessment-user-history-card">

                <div className="assessment-history-heading">

                  <div>

                    <h3>
                      Assessment History
                    </h3>

                    <p>
                      Newest assessment first. Open an assessment to review the user's item-level answers and scoring summary.
                    </p>

                  </div>

                </div>


                <div className="assessment-history-list">

                  {selectedHistory.map(
                    row => (

                      <button

                        type="button"

                        key={
                          row.id
                        }

                        className={
                          `${
                            row.id ===
                              selected.id
                              ? "assessment-history-item active"
                              : "assessment-history-item"
                          } ${
                            assessmentPriorityOutlineClassName(
                              row.priority
                            )
                          }`
                        }

                        onClick={
                          () =>
                            selectAssessmentVersion(
                              row
                            )
                        }

                      >

                        <div className="assessment-history-item-top">

                          <div>

                            <strong>
                              {
                                formatRecordDateTime(
                                  row.createdAt
                                )
                              }
                            </strong>

                            <small>
                              {
                                assessmentCaseStatusDisplayLabel(
                                  row.status
                                )
                              }
                            </small>

                          </div>


                          <span
                            className={
                              priorityClassName(
                                row.priority
                              )
                            }
                          >
                            {
                              row.priority ||
                              "No severity"
                            }
                          </span>

                        </div>


                        {
                          renderHistoryScores(
                            row
                          )
                        }


                        <span className="assessment-history-open-label">
                          {
                            row.id ===
                              selected.id
                              ? "Currently viewing"
                              : "View this assessment"
                          }
                        </span>

                      </button>

                    )
                  )}

                </div>

              </section>


              {/* Phase 9C: compare only matching instruments across consecutive assessments. */}
              {(() => {
                const currentIndex = selectedHistory.findIndex(item => item.id === selected.id);
                const previous = currentIndex >= 0 ? selectedHistory[currentIndex + 1] : null;
                const current = selected.instrumentResults;
                const prior = previous?.instrumentResults;
                if (!previous || !current || !prior) return (
                  <section className="review-request-modal-card phase9-comparison-card">
                    <h3>Assessment Score Comparison</h3>
                    <p className="phase9-history-note">{!previous
                      ? "No earlier assessment is available for comparison."
                      : "Comparable itemized scores are unavailable for one of these assessments."}</p>
                  </section>
                );
                const metrics = [
                  {label: "WHO-5 Well-Being", path: ["who5", "percentageScore"], max: 100, higherBetter: true},
                  {label: "PHQ-9 Depression", path: ["phq9", "totalScore"], max: 27, higherBetter: false},
                  {label: "GAD-7 Anxiety", path: ["gad7", "totalScore"], max: 21, higherBetter: false},
                  {label: "DASS-21 Depression", path: ["dass21", "depression", "adjustedScore"], max: 42, higherBetter: false},
                  {label: "DASS-21 Anxiety", path: ["dass21", "anxiety", "adjustedScore"], max: 42, higherBetter: false},
                  {label: "DASS-21 Stress", path: ["dass21", "stress", "adjustedScore"], max: 42, higherBetter: false}
                ];
                const readNumber = (obj, path) => {
                  const value = path.reduce((acc, key) => acc?.[key], obj);
                  return typeof value === "number" && Number.isFinite(value) ? value : null;
                };
                const comparable = metrics.map(metric => ({
                  ...metric,
                  before: readNumber(prior, metric.path),
                  after: readNumber(current, metric.path)
                })).filter(metric => metric.before !== null && metric.after !== null);
                return (
                  <section className="review-request-modal-card phase9-comparison-card">
                    <h3>Assessment Score Comparison</h3>
                    <p className="phase9-history-note">Previous: {formatRecordDateTime(previous.createdAt)} · Selected: {formatRecordDateTime(selected.createdAt)}. Each instrument is compared separately; these screening results are not diagnoses.</p>
                    {comparable.length ? (
                      <div className="phase9-comparison-grid">
                        {comparable.map(metric => {
                          const delta = metric.after - metric.before;
                          const direction = delta === 0 ? "No score change" :
                            (delta > 0 ? "Increased" : "Decreased");
                          const trend = delta === 0 ? "Unchanged" :
                            ((delta > 0) === metric.higherBetter ? "Favorable direction" : "Unfavorable direction");
                          return (
                            <div className="phase9-comparison-metric" key={metric.label}>
                              <strong>{metric.label}</strong>
                              <span>{metric.before}/{metric.max} → {metric.after}/{metric.max}</span>
                              <small>{direction} by {Math.abs(delta)} point{Math.abs(delta) === 1 ? "" : "s"} · {trend}</small>
                            </div>
                          );
                        })}
                      </div>
                    ) : <p className="phase9-history-note">No matching instrument scores are available for these two assessments.</p>}
                    <p className="phase9-history-note">Changes in scores alone do not establish clinical improvement or deterioration. Review the dates, answers, and clinical context.</p>
                  </section>
                );
              })()}

              <section className="review-request-modal-card assessment-selected-detail-card">

                <div className="assessment-selected-detail-heading">

                  <div>

                    <h3>
                      Selected Assessment Details
                    </h3>

                    <p>
                      {
                        formatRecordDateTime(
                          selected.createdAt
                        )
                      }
                    </p>

                  </div>

                </div>


                {selected.instrumentResults

                  ? (

                    <>

                      <div className="assessment-review-score-grid">

                        <div className="review-request-detail-item">

                          <span>
                            WHO-5
                          </span>

                          <strong>
                            {
                              selected.instrumentResults
                                ?.who5
                                ?.percentageScore
                            }/100
                          </strong>

                          <small>
                            Raw:
                            {" "}
                            {
                              selected.instrumentResults
                                ?.who5
                                ?.rawScore
                            }/25
                          </small>

                          <p>
                            {
                              selected.instrumentResults
                                ?.who5
                                ?.interpretation
                            }
                          </p>

                        </div>


                        <div className="review-request-detail-item">

                          <span>
                            PHQ-9
                          </span>

                          <strong>
                            {
                              selected.instrumentResults
                                ?.phq9
                                ?.totalScore
                            }/27
                          </strong>

                          <small>
                            {
                              selected.instrumentResults
                                ?.phq9
                                ?.severity
                            }
                            {" "}
                            symptom range
                          </small>

                        </div>


                        <div className="review-request-detail-item">

                          <span>
                            GAD-7
                          </span>

                          <strong>
                            {
                              selected.instrumentResults
                                ?.gad7
                                ?.totalScore
                            }/21
                          </strong>

                          <small>
                            {
                              selected.instrumentResults
                                ?.gad7
                                ?.severity
                            }
                            {" "}
                            symptom range
                          </small>

                        </div>


                        {selected.instrumentResults
                          ?.dass21
                          ?.depression

                          ? (

                            <>

                              <div className="review-request-detail-item">

                                <span>
                                  DASS-21 Depression
                                </span>

                                <strong>
                                  {
                                    selected.instrumentResults
                                      .dass21
                                      .depression
                                      .adjustedScore
                                  }/42
                                </strong>

                                <small>
                                  Raw:
                                  {" "}
                                  {
                                    selected.instrumentResults
                                      .dass21
                                      .depression
                                      .rawScore
                                  }/21
                                </small>

                              </div>


                              <div className="review-request-detail-item">

                                <span>
                                  DASS-21 Anxiety
                                </span>

                                <strong>
                                  {
                                    selected.instrumentResults
                                      .dass21
                                      .anxiety
                                      .adjustedScore
                                  }/42
                                </strong>

                                <small>
                                  Raw:
                                  {" "}
                                  {
                                    selected.instrumentResults
                                      .dass21
                                      .anxiety
                                      .rawScore
                                  }/21
                                </small>

                              </div>


                              <div className="review-request-detail-item">

                                <span>
                                  DASS-21 Stress
                                </span>

                                <strong>
                                  {
                                    selected.instrumentResults
                                      .dass21
                                      .stress
                                      .adjustedScore
                                  }/42
                                </strong>

                                <small>
                                  Raw:
                                  {" "}
                                  {
                                    selected.instrumentResults
                                      .dass21
                                      .stress
                                      .rawScore
                                  }/21
                                </small>

                              </div>

                            </>

                          )

                          : (

                            <div className="review-request-detail-item">

                              <span>
                                DASS-21 Legacy Total
                              </span>

                              <strong>
                                {
                                  selected.instrumentResults
                                    ?.dass21
                                    ?.totalScore ??
                                  "—"
                                }/63
                              </strong>

                              <small>
                                Older record without separate subscale scores
                              </small>

                            </div>

                          )
                        }

                      </div>


                      <div className="review-request-detail-grid assessment-review-meta-grid">

                        <div className="review-request-detail-item">

                          <span>
                            Standardized Assessment Severity
                          </span>

                          <strong>
                            {
                              selected.priority ||
                              "Not available"
                            }
                          </strong>

                        </div>


                        <div className="review-request-detail-item">

                          <span>
                            PHQ-9 Functional Difficulty
                          </span>

                          <strong>
                            {
                              selected.instrumentResults
                                ?.phq9
                                ?.difficulty ||
                              selected.phq9Difficulty ||
                              "Not provided"
                            }
                          </strong>

                        </div>


                        <div className="review-request-detail-item">

                          <span>
                            College / Office
                          </span>

                          <strong>
                            {
                              selected.department ||
                              "Not provided"
                            }
                          </strong>

                        </div>


                        <div className="review-request-detail-item">

                          <span>
                            Program
                          </span>

                          <strong>
                            {
                              selected.program ||
                              "Not provided"
                            }
                          </strong>

                        </div>


                        <div className="review-request-detail-item full">

                          <span>
                            Counselor Recommendation
                          </span>

                          <strong className="review-request-details-text">
                            {
                              selected.recommendation ||
                              "No recommendation available."
                            }
                          </strong>

                        </div>


                        {selected.notes && (

                          <div className="review-request-detail-item full">

                            <span>
                              User's Additional Notes
                            </span>

                            <strong className="review-request-details-text">
                              {
                                selected.notes
                              }
                            </strong>

                          </div>

                        )}

                      </div>

                    </>

                  )

                  : (

                    <div className="review-request-detail-grid">

                      <div className="review-request-detail-item">

                        <span>
                          Legacy Assessment Score
                        </span>

                        <strong>
                          {
                            selected.score ??
                            "Not available"
                          }

                          {
                            selected.score !==
                            undefined &&
                            selected.score !==
                            null
                              ? "/100"
                              : ""
                          }
                        </strong>

                      </div>


                      <div className="review-request-detail-item">

                        <span>
                          Severity Level
                        </span>

                        <strong>
                          {
                            selected.priority ||
                            "Not available"
                          }
                        </strong>

                      </div>


                      <div className="review-request-detail-item">

                        <span>
                          College / Office
                        </span>

                        <strong>
                          {
                            selected.department ||
                            "Not provided"
                          }
                        </strong>

                      </div>


                      <div className="review-request-detail-item">

                        <span>
                          Program
                        </span>

                        <strong>
                          {
                            selected.program ||
                            "Not provided"
                          }
                        </strong>

                      </div>


                      <div className="review-request-detail-item full">

                        <span>
                          System Recommendation
                        </span>

                        <strong className="review-request-details-text">
                          {
                            selected.recommendation ||
                            "No recommendation available."
                          }
                        </strong>

                      </div>


                      {selected.notes && (

                        <div className="review-request-detail-item full">

                          <span>
                            User's Additional Notes
                          </span>

                          <strong className="review-request-details-text">
                            {
                              selected.notes
                            }
                          </strong>

                        </div>

                      )}

                    </div>

                  )
                }

              </section>


              {user.role ===
                "counselor" && (

                <section className="review-request-modal-card assessment-answer-review-card">

                  {
                    renderAssessmentAnswers(
                      selected
                    )
                  }

                </section>

              )}


              {(assessmentResultsOnly || (user.role === "counselor" && selected.assignedCounselorId && selected.assignedCounselorId !== user.id)) ? (
                <div className="review-request-modal-actions" style={{ justifyContent: "flex-end", alignItems: "center" }}>
                  {user.role === "counselor" && selected.assignedCounselorId !== user.id && (
                    <p role="note">Transferred assessment — read-only history. The receiving counselor manages status and remarks.</p>
                  )}
                  <button type="button" className="secondary-button" onClick={closeAssessmentReview}>
                    Close
                  </button>
                </div>
              ) : (
              <section className="review-request-modal-card review-request-update-card assessment-case-update-card">

                <h3>
                  {
                    isSuperAdmin
                      ? "Case Review"
                      : "Counselor Review"
                  }
                </h3>


                <p className="assessment-review-record-note">
                  Changes below apply only to the currently selected assessment dated
                  {" "}
                  {
                    formatRecordDateTime(
                      selected.createdAt
                    )
                  }.
                </p>


                <label>

                  Status

                  <select
                    disabled={assessmentCaseStatusLabel(selected.status) !== "For review"}
                    value={assessmentCaseStatusLabel(selected.status) === "For review" ? statusDraft : assessmentCaseStatusLabel(selected.status)}

                    onChange={
                      event =>
                        setStatusDraft(
                          event.target.value
                        )
                    }

                  >

                    <option value="" disabled>Select status</option>
                    {(assessmentCaseStatusLabel(selected.status) === "For review"
                      ? allowedAssessmentStatuses(selected.status).filter(status => status !== "Approved")
                      : [assessmentCaseStatusLabel(selected.status)]
                    ).map(
                      status => (

                        <option
                          key={status}
                          value={status}
                        >
                          {assessmentCaseStatusDisplayLabel(
                            status
                          )}
                        </option>

                      )
                    )}

                  </select>

                </label>


                <label>

                  {
                    isSuperAdmin
                      ? "Case remarks"
                      : "Counselor remarks"
                  }

                  <textarea
                    disabled={savingCase || (assessmentCaseStatusLabel(selected.status) !== "For review" && !editingFinalizedRemarks)}
                    rows={isSuperAdmin ? 5 : 9}

                    value={
                      remarksDraft
                    }

                    onChange={
                      event =>
                        setRemarksDraft(
                          event.target.value
                        )
                    }

                    placeholder="Add remarks, recommendations, or instructions."

                  />

                </label>


                {assessmentCaseStatusLabel(selected.status) !==
                  "For review" && (

                  <div className="notice">

                    <strong>
                      Assessment case finalized
                    </strong>

                    <p style={{ marginBottom: 0 }}>
                      This case status is final and cannot be edited. The student
                      may submit a new assessment without a waiting period.
                      Only one assessment may be active at a time.
                    </p>

                  </div>

                )}




                <div className="review-request-modal-actions">

                  <button

                    type="button"

                    className="secondary-button"

                    onClick={
                      closeAssessmentReview
                    }

                  >
                    Close
                  </button>


                  {assessmentCaseStatusLabel(selected.status) !== "For review" && (
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={savingCase}
                      onClick={() => {
                        if (editingFinalizedRemarks) {
                          setRemarksDraft(selected.counselorRemarks || "");
                          setEditingFinalizedRemarks(false);
                        } else {
                          setEditingFinalizedRemarks(true);
                        }
                      }}
                    >
                      {editingFinalizedRemarks ? "Cancel edit" : "Edit remarks"}
                    </button>
                  )}

                  <button

                    type="button"

                    className="primary-button"

                    disabled={
                      savingCase || (assessmentCaseStatusLabel(selected.status) === "For review" ? !statusDraft : (!editingFinalizedRemarks || remarksDraft === (selected.counselorRemarks || "")))
                    }

                    onClick={
                      assessmentCaseStatusLabel(selected.status) === "For review" ? saveAssessmentUpdate : saveFinalizedAssessmentRemarks
                    }

                  >

                    {
                      savingCase
                        ? "Saving..."
                        : assessmentCaseStatusLabel(selected.status) === "For review" ? "Save case update" : "Save remarks"
                    }

                  </button>

                </div>

              </section>
              )}

            </div>

          </section>

        </div>

      )}

    </>

  );
}


// ======================================================
// COUNSELING REQUEST MANAGEMENT
// Counselor / Super Admin
// ======================================================

function CounselingRequestsManagement() {

  const { user } =
    useAuth();


  const location =
    useLocation();


  const navigate =
    useNavigate();
  const requestIdFromUrl = readScreenId(location.search, 'request');
  // Only an opaque, authorized counseling request ID enters the URL.
  const historyRequestIdFromUrl = readScreenId(location.search, 'history');


  const allowedRoles = [
    "counselor",
    "super_admin"
  ];


  const hasAccess =
    allowedRoles.includes(
      user.role
    );


  const isSuperAdmin =
    user.role ===
    "super_admin";


  // A counseling request that is already assigned to another
  // counselor remains viewable for record continuity, but the
  // former counselor must not be able to change it.
  function requestIsReadOnly(
    row
  ) {

    return Boolean(
      user.role === "super_admin" ||
      (user.role === "counselor" && row?.assignedCounselorId && row.assignedCounselorId !== user.id)
    );
  }


  const departmentConsultations =
    useRows(
      "consultations",
      !hasAccess
        ? {
            ownerId:
              "__NO_ACCESS__"
          }
        : isSuperAdmin
          ? {}
          : {
              department:
                user.department
            }
    );


  const assignedConsultations =
    useRows(
      "consultations",
      !hasAccess ||
      isSuperAdmin
        ? {
            ownerId:
              "__NO_ACCESS__"
          }
        : {
            assignedCounselorId:
              user.id
          }
    );


  const rows =
    useMemo(
      () =>
        isSuperAdmin
          ? departmentConsultations
          : mergeRowsById(
              departmentConsultations,
              assignedConsultations
            ),
      [
        isSuperAdmin,
        departmentConsultations,
        assignedConsultations
      ]
    );


  // Assessment visibility is enforced by Firestore queries and Security Rules.
  // College-only filtering would hide students transferred to this counselor.
  const assessmentRows =
    useRows(
      "assessments",
      !hasAccess
        ? {
            ownerId:
              "__NO_ACCESS__"
          }
        : {}
    );


  const counselors =
    useRows(
      "counselorDirectory",
      {
        active:
          true
      }
    );


  const transferCounselorOptions =
    useMemo(
      () =>
        counselors
          .filter(
            counselor =>
              counselor.active ===
                true &&
              Boolean(
                counselor.counselorId ||
                counselor.id
              )
          )
          .map(
            counselor => ({
              ...counselor,

              id:
                counselor.counselorId ||
                counselor.id
            })
          ),
      [
        counselors
      ]
    );


  // Firestore Security Rules restrict transfers to authorized participants.
  const transferRequests = useRows("transferRequests", {});


  const latestAssessmentByOwner =
    useMemo(
      () => {

        const map = {};


        assessmentRows.forEach(
          assessment => {

            const ownerId =
              assessment.ownerId;


            if (
              ownerId &&
              !map[
                ownerId
              ]
            ) {

              map[
                ownerId
              ] = assessment;
            }
          }
        );


        return map;
      },
      [
        assessmentRows
      ]
    );


  const enrichedRows =
    useMemo(
      () =>
        rows.map(
          row => {

            const latestAssessment =
              latestAssessmentByOwner[
                row.ownerId
              ];


            return {

              ...row,

              role:
                row.role ||
                latestAssessment
                  ?.role ||
                "",

              program:
                row.program ||
                latestAssessment
                  ?.program ||
                "",

              priority:
                latestAssessment
                  ?.priority ||
                "No Assessment",

              urgencyLevel:
                row.urgencyLevel ||
                counselingUrgencyForConcern(row.category),

              urgencyRank:
                Number(row.urgencyRank || counselingUrgencyRank(row.category))

            };
          }
        ),
      [
        rows,
        latestAssessmentByOwner
      ]
    );


  const [expandedCounselingHistoryStudent, setExpandedCounselingHistoryStudent] = useState(null);
  const closingHistoryIdV19Ref = useRef("");
  // Restore the Counseling History dialog after reload by resolving the
  // requested session against this role's authorized request collection.
  // No personal data or private notes are kept in browser storage or the URL.
  useEffect(() => {
    if (!historyRequestIdFromUrl) {
      closingHistoryIdV19Ref.current = "";
      setExpandedCounselingHistoryStudent(null);
      return;
    }
    if (closingHistoryIdV19Ref.current === historyRequestIdFromUrl) return;
    if (rowsAreLoading(rows) || firstRowsError(rows)) return;
    const authorized = enrichedRows.find(row =>
      String(row.id) === historyRequestIdFromUrl &&
      counselingRequestIsTerminal(row.status)
    );
    if (authorized) {
      setExpandedCounselingHistoryStudent(
        authorized.ownerId || authorized.ownerName || authorized.id
      );
    } else {
      setExpandedCounselingHistoryStudent(null);
    }
  }, [historyRequestIdFromUrl, enrichedRows]);

  function closeCounselingHistory() {
    closingHistoryIdV19Ref.current = historyRequestIdFromUrl;
    navigate(screenRouteWithParams(location, { history: null }), { replace: true, state: null });
    setExpandedCounselingHistoryStudent(null);
  }

  const [
    collegeFilter,
    setCollegeFilter
  ] = useState("all");


  const [
    programFilter,
    setProgramFilter
  ] = useState("all");


  const [
    statusFilter,
    setStatusFilter
  ] = useState("all");


  const [
    urgencyFilter,
    setUrgencyFilter
  ] = useState("all");


  const requestCollegeOptions =
    Array.from(
      new Set(
        enrichedRows.map(
          row =>
            counselorCollegeLabel(
              row.department
            )
        )
      )
    )
      .sort(
        (a, b) =>
          a.localeCompare(b)
      );


  const requestRowsForProgramOptions =
    enrichedRows.filter(
      row => {

        if (
          !isSuperAdmin ||
          collegeFilter === "all"
        ) {

          return true;
        }


        return (
          counselorCollegeLabel(
            row.department
          ) ===
          collegeFilter
        );
      }
    );


  const requestProgramOptions =
    Array.from(
      new Set(
        requestRowsForProgramOptions.map(
          row =>
            counselorProgramLabel(
              row.program
            )
        )
      )
    )
      .sort(
        (a, b) =>
          a.localeCompare(b)
      );


  // Build the options from real request statuses (including legacy values),
  // not assessment severity. College filtering also scopes these options.
  const requestStatusOptions =
    Array.from(
      new Set(
        requestRowsForProgramOptions.map(
          row =>
            normalizeCounselingRequestStatus(row.status) ||
            "Pending approval"
        )
      )
    ).sort((a, b) => a.localeCompare(b));


  const filteredRequestRows =
    enrichedRows.filter(
      row => {

        const college =
          counselorCollegeLabel(
            row.department
          );


        const program =
          counselorProgramLabel(
            row.program
          );


        const matchesCollege =
          !isSuperAdmin ||
          collegeFilter === "all" ||
          college ===
            collegeFilter;


        const matchesProgram =
          programFilter === "all" ||
          program ===
            programFilter;


        const matchesStatus =
          statusFilter === "all" ||
          (normalizeCounselingRequestStatus(row.status) ||
            "Pending approval") === statusFilter;


        const matchesUrgency =
          urgencyFilter === "all" ||
          (row.urgencyLevel || counselingUrgencyForConcern(row.category)) === urgencyFilter;


        return (
          matchesCollege &&
          matchesProgram &&
          matchesStatus &&
          matchesUrgency
        );
      }
    );


  const actionableRequestRows =
    filteredRequestRows
      .filter(
        row =>
          !Number(
            row.sessionNumber ||
            0
          ) &&
          !counselingRequestHiddenFromRequestList(
            row.status
          )
      )
      .sort((a, b) =>
        Number(b.urgencyRank || counselingUrgencyRank(b.category)) -
          Number(a.urgencyRank || counselingUrgencyRank(a.category)) ||
        newestRecordFirst(a, b)
      );


  const groupedRequestUsers =
    useMemo(
      () => {

        const groups =
          new Map();


        actionableRequestRows.forEach(
          row => {

            const key =
              row.ownerId ||
              row.ownerName ||
              row.id;


            if (
              !groups.has(
                key
              )
            ) {

              groups.set(
                key,
                {
                  ownerId:
                    row.ownerId ||
                    key,

                  ownerName:
                    row.ownerName ||
                    "User",

                  role:
                    row.role ||
                    "",

                  program:
                    row.program ||
                    "",

                  rows:
                    []
                }
              );
            }


            groups
              .get(
                key
              )
              .rows.push(
                row
              );
          }
        );


        return Array.from(
          groups.values()
        )
          .map(
            group => ({
              ...group,

              rows:
                [...group.rows]
                  .sort((a, b) =>
                    Number(b.urgencyRank || counselingUrgencyRank(b.category)) -
                      Number(a.urgencyRank || counselingUrgencyRank(a.category)) ||
                    newestRecordFirst(a, b)
                  )
            })
          )
          .sort(
            (
              a,
              b
            ) => {

              const urgencyDifference =
                Number(b.rows[0]?.urgencyRank || counselingUrgencyRank(b.rows[0]?.category)) -
                Number(a.rows[0]?.urgencyRank || counselingUrgencyRank(a.rows[0]?.category));


              if (urgencyDifference !== 0) {
                return urgencyDifference;
              }


              const newestDifference =
                newestRecordFirst(
                  a.rows[0] ||
                    {},
                  b.rows[0] ||
                    {}
                );


              if (
                newestDifference !==
                  0
              ) {

                return newestDifference;
              }


              return String(
                a.ownerName ||
                ""
              ).localeCompare(
                String(
                  b.ownerName ||
                  ""
                )
              );
            }
          );
      },
      [
        actionableRequestRows
      ]
    );


  const [selected, setSelected] =
    useState(null);
  const [showInitialSessionDetails, setShowInitialSessionDetails] = useState(false);
  useEffect(() => { setShowInitialSessionDetails(false); }, [selected?.id]);

  // Separate session history; never infer follow-ups from the consultation's session number.
  const [caseSessions, setCaseSessions] = useState([]);
  const [caseSessionsLoading, setCaseSessionsLoading] = useState(false);
  const [caseSessionsError, setCaseSessionsError] = useState("");
  const [caseSessionsRefresh, setCaseSessionsRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setCaseSessions([]);
    setCaseSessionsError("");
    if (!selected?.id || !["counselor","super_admin"].includes(user.role) ||
        (user.role === "counselor" && requestIsReadOnly(selected))) {
      setCaseSessionsLoading(false);
      return () => { active = false; };
    }
    setCaseSessionsLoading(true);
    listCaseSessions(selected.id)
      .then(rows => { if (active) setCaseSessions(Array.isArray(rows) ? rows : []); })
      .catch(error => { if (active) setCaseSessionsError(error?.message || "Could not load sessions."); })
      .finally(() => { if (active) setCaseSessionsLoading(false); });
    return () => { active = false; };
  }, [selected?.id, selected?.ownerId, user.role, user.id, caseSessionsRefresh]);


  // Phase 6C: only the highest-numbered session remains editable.
  // Session 1 is the legacy consultation, so it is locked as soon as a follow-up exists.
  // Request numbering is independent of internal follow-up session IDs.
  const selectedRequestOrdinal = selected ? (() => {
    const requests = enrichedRows.filter(row => row.ownerId === selected.ownerId);
    const ordered = [...requests].sort((a, b) =>
      String(a.createdAt || a.date || "").localeCompare(String(b.createdAt || b.date || "")) ||
      String(a.id).localeCompare(String(b.id)));
    const index = ordered.findIndex(row => row.id === selected.id);
    return index >= 0 ? index + 1 : 1;
  })() : 1;
  const followupSessionLabel = number => `Session ${selectedRequestOrdinal}.${Math.max(1, Number(number || 2) - 1)}`;
  const latestFollowupNumber = Math.max(0, ...caseSessions.map(item => Number(item.sessionNumber) || 0));
  const originalSessionLocked = caseSessions.length > 0;
  // The original request can retain a legacy Pending approval status even after follow-ups.
  // Derive the counselor-facing case label from verified session records, without changing stored history.
  const selectedCounselingDisplayStatus = selected && caseSessions.length > 0 && !counselingRequestIsTerminal(selected.status)
    ? (caseSessions.some(session => String(session.status || "").toLowerCase() === "terminated")
        ? "Terminated" : "Follow-up Counseling")
    : normalizeCounselingRequestStatus(selected?.status) || "Pending approval";
  useEffect(() => {
    if (originalSessionLocked || caseSessionsLoading || caseSessionsError) setReviewEditing(false);
  }, [originalSessionLocked, caseSessionsLoading, caseSessionsError]);

  // Notes for an individual follow-up session; separate from legacy case notes.
  const [activeFollowupSessionId, setActiveFollowupSessionId] = useState("");
  const activeFollowupRecord = caseSessions.find(item => item.id === activeFollowupSessionId);
  const activeFollowupTerminated = activeFollowupRecord?.status?.trim().toLowerCase() === "terminated";
  const activeFollowupIsLatest = Boolean(activeFollowupSessionId) &&
    caseSessions.some(item => item.id === activeFollowupSessionId && Number(item.sessionNumber) === latestFollowupNumber);
  useEffect(() => {
    if (activeFollowupSessionId && (!activeFollowupIsLatest || activeFollowupTerminated)) setFollowupNotesMode("view");
  }, [activeFollowupSessionId, activeFollowupIsLatest, activeFollowupTerminated]);
  const [followupNotes, setFollowupNotes] = useState({caseHistory:"",sessionSummary:"",observation:"",recommendations:""});
  const [followupNotesLoading, setFollowupNotesLoading] = useState(false);
  const [followupNotesSaving, setFollowupNotesSaving] = useState(false);
  const [followupRemarks, setFollowupRemarks] = useState("");
  const [followupRemarksDirty, setFollowupRemarksDirty] = useState(false);
  const [followupNotesMode, setFollowupNotesMode] = useState("view");
  const [followupStatus, setFollowupStatus] = useState("");
  const [followupDate, setFollowupDate] = useState("");
  const [followupTime, setFollowupTime] = useState("");
  const [followupStatusDirty, setFollowupStatusDirty] = useState(false);
  const [followupVacantSlots, setFollowupVacantSlots] = useState([]);
  const [followupVacantError, setFollowupVacantError] = useState("");
  const [followupVacantLoading, setFollowupVacantLoading] = useState(false);
  useEffect(() => {
    const session = caseSessions.find(s => s.id === activeFollowupSessionId);
    const savedStatus = String(session?.status || "").trim();
    setFollowupStatus(savedStatus.toLowerCase() === "scheduled" ? "Scheduled for counseling" : savedStatus);
    setFollowupDate(""); setFollowupTime(""); setFollowupStatusDirty(false);
  }, [activeFollowupSessionId, caseSessionsRefresh]);
  useEffect(() => {
    let active = true;
    setFollowupVacantSlots([]); setFollowupVacantError(""); setFollowupVacantLoading(false);
    if (!activeFollowupSessionId || !["Rescheduled", "Follow-up Counseling"].includes(followupStatus) || !selected?.id || !selected?.ownerId) return () => { active=false; };
    setFollowupVacantLoading(true);
    getCounselingStudentVacantSlots(selected.id)
      .then(slots => { if (active) setFollowupVacantSlots(slots); })
      .catch(err => { if (active) setFollowupVacantError(err?.message || "Cannot load vacant hours"); })
      .finally(() => { if (active) setFollowupVacantLoading(false); });
    return () => { active=false; };
  }, [activeFollowupSessionId, followupStatus, selected?.id, selected?.ownerId]);
  const [followupNotesDirty, setFollowupNotesDirty] = useState(false);
  const [followupNotesError, setFollowupNotesError] = useState("");
  const [followupNotesMessage, setFollowupNotesMessage] = useState("");
  useEffect(() => {
    let active = true;
    setFollowupNotes({caseHistory:"",sessionSummary:"",observation:"",recommendations:""});
    setFollowupNotesDirty(false);
    setFollowupRemarksDirty(false);
    const savedFollowup = caseSessions.find(s => s.id === activeFollowupSessionId);
    setFollowupRemarks(savedFollowup?.counselorRemarks || savedFollowup?.remarks || "");
    setFollowupNotesError("");
    setFollowupNotesMessage("");
    if (!activeFollowupSessionId || user.role !== "counselor" || !selected || requestIsReadOnly(selected) ||
        !caseSessions.some(s => s.id === activeFollowupSessionId)) {
      setFollowupNotesLoading(false);
      return () => { active = false; };
    }
    setFollowupNotesLoading(true);
    getSessionPrivateNotes(activeFollowupSessionId)
      .then(notes => { if (active) setFollowupNotes({
        caseHistory: notes?.caseHistory || "", sessionSummary: notes?.sessionSummary || "",
        observation: notes?.observation || "", recommendations: notes?.recommendations || ""
      }); })
      .catch(err => { if (active) setFollowupNotesError(err?.message || "Unable to load session notes."); })
      .finally(() => { if (active) setFollowupNotesLoading(false); });
    return () => { active = false; };
  }, [activeFollowupSessionId, selected?.id, selected?.assignedCounselorId, user.id, user.role, caseSessionsRefresh]);

  async function saveFollowupNotes() {
    if (!activeFollowupSessionId || !selected || followupNotesSaving || followupNotesLoading ||
        user.role !== "counselor" || requestIsReadOnly(selected)) return;
    if (!activeFollowupIsLatest || activeFollowupTerminated || caseSessionsLoading || caseSessionsError) {
      setFollowupNotesError("This is a previous session. Only the latest session can be edited.");
      setFollowupNotesMode("view");
      return;
    }
    setFollowupNotesSaving(true);
    setFollowupNotesError("");
    setFollowupNotesMessage("");
    let notificationFailed = false;
    try {
      // Save documentation before closing the session. Terminated sessions are immutable.
      if (followupNotesDirty) await saveSessionPrivateNotes(activeFollowupSessionId, followupNotes);
      if (followupRemarksDirty) {
        const previousRemarks = String(activeFollowupRecord?.counselorRemarks || activeFollowupRecord?.remarks || "").trim();
        const updatedRemarks = String(followupRemarks || "").trim();
        await saveSessionRemarks(activeFollowupSessionId, followupRemarks);
        if (updatedRemarks !== previousRemarks && selected.ownerId) {
          // No confidential note content in student-facing notifications.
          try {
            await createNotification({
              ownerId: selected.ownerId,
              title: "Counseling session updated",
              message: "Your Guidance Counselor updated your counseling session remarks. Open Counseling to review your updates.",
              notificationType: "counselor_update",
              sourceType: "consultation",
              sourceId: selected.id,
              consultationId: selected.id,
              targetPath: "/consultations"
            });
          } catch (notificationError) {
            // Remarks were already saved. Do not falsely report that saving failed.
            notificationFailed = true;
            console.error("MindTrack student notification failed", notificationError);
          }
        }
      }
      if (followupStatusDirty) {
        if (!followupStatus) throw new Error("Choose a session status.");
        if (["Rescheduled", "Follow-up Counseling"].includes(followupStatus)) {
          if (!followupDate || !followupTime) throw new Error("Choose a new date and vacant time.");
          if (followupVacantLoading || followupVacantError) throw new Error("Student availability could not be verified.");
          if (followupVacantSlots.length && !isStudentVacantAt(followupVacantSlots, followupDate, followupTime))
            throw new Error("Choose a time within the student's saved vacant hours.");
          if (!COUNSELING_TIME_SLOTS.includes(followupTime) || isPastCounselingDate(followupDate) ||
              isWeekendCounselingDate(followupDate) || counselingHolidayName(followupDate))
            throw new Error("Choose a future available weekday and valid counseling time.");
          const latestVacant = await getCounselingStudentVacantSlots(selected.id);
          if (latestVacant.length && !isStudentVacantAt(latestVacant, followupDate, followupTime))
            throw new Error("The student's vacant hours changed. Please select another time.");
        }
        if (followupStatus === "Follow-up Counseling") {
          const currentSession = caseSessions.find(s => s.id === activeFollowupSessionId);
          if (!currentSession || currentSession.sessionNumber !== Math.max(...caseSessions.map(s => Number(s.sessionNumber) || 0)))
            throw new Error("Only the latest session can create a new follow-up.");
          if (!followupDate || !followupTime) throw new Error("Choose the next session's date and vacant time.");
          if (followupVacantLoading || followupVacantError) throw new Error("Student availability could not be verified.");
          if (!COUNSELING_TIME_SLOTS.includes(followupTime) ||
              (followupVacantSlots.length && !isStudentVacantAt(followupVacantSlots, followupDate, followupTime)))
            throw new Error("Choose a valid time within the student's saved vacant hours.");
          if (isPastCounselingDate(followupDate) || isWeekendCounselingDate(followupDate) || counselingHolidayName(followupDate))
            throw new Error("Choose a future available weekday that is not a holiday.");
          const match = followupTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
          if (!match) throw new Error("Invalid counseling time.");
          const hour24 = (Number(match[1]) % 12) + (match[3].toUpperCase() === "PM" ? 12 : 0);
          const dbTime = `${String(hour24).padStart(2, "0")}:${match[2]}:00`;
          // The session service marks the source session for follow-up and books the next session.
          // If booking fails, neither operation is committed.
          await bookFollowupFromSession(activeFollowupSessionId, followupDate, dbTime);
        } else {
          await updateFollowupSession(activeFollowupSessionId, followupStatus,
            followupStatus === "Rescheduled" ? followupDate : null,
            followupStatus === "Rescheduled" ? followupTime : null);
        }
      }
      setFollowupNotesDirty(false);
      setFollowupRemarksDirty(false);
      setFollowupStatusDirty(false);
      setCaseSessionsRefresh(v => v + 1);
      if (followupStatus === "Follow-up Counseling" || followupStatus === "Terminated") {
        // The previous session or the terminated case is now read-only.
        if (followupStatus === "Terminated") {
          setSelected(current => current?.id === selected.id ? { ...current, status: "Terminated" } : current);
        }
        setActiveFollowupSessionId("");
        setFollowupNotesMode("view");
      } else {
        setFollowupNotesMessage(notificationFailed ? "Session saved, but student notification failed. Check notification API permissions." : "Session changes saved securely.");
      }
    } catch (err) {
      setFollowupNotesError(err?.message || "Unable to save session notes.");
    } finally { setFollowupNotesSaving(false); }
  }

  // A request opens in read-only mode. Editing is an explicit action.
  const [reviewEditing, setReviewEditing] = useState(false);
  const [transferSuccessV37, setTransferSuccessV37] = useState(false);
  const transferInFlightV37 = useRef(false);

  const [
    transferTargetCounselorId,
    setTransferTargetCounselorId
  ] = useState("");


  const [
    statusDraft,
    setStatusDraft
  ] = useState("");


  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");
  const [studentVacantSlots, setStudentVacantSlots] = useState([]);
  const [studentVacantLoading, setStudentVacantLoading] = useState(false);
  const [studentVacantError, setStudentVacantError] = useState("");

  useEffect(() => {
    let active = true;
    if (!selected?.id || !selected?.ownerId || !["Rescheduled", "Follow-up Counseling"].includes(statusDraft)) {
      setStudentVacantSlots([]);
      setStudentVacantError("");
      setStudentVacantLoading(false);
      return () => { active = false; };
    }
    setStudentVacantSlots([]);
    setStudentVacantLoading(true);
    setStudentVacantError("");
    getCounselingStudentVacantSlots(selected.id)
      .then(slots => { if (active) setStudentVacantSlots(slots); })
      .catch(err => { if (active) setStudentVacantError(err?.message || "Unable to read student vacant time."); })
      .finally(() => { if (active) setStudentVacantLoading(false); });
    return () => { active = false; };
  }, [selected?.id, selected?.ownerId, statusDraft]);

  useEffect(() => {
    setRescheduleDate("");
    setRescheduleTime("");
  }, [selected?.id]);

  const [
    remarksDraft,
    setRemarksDraft
  ] = useState("");


  const [
    privateCaseHistoryDraft,
    setPrivateCaseHistoryDraft
  ] = useState("");


  const [
    privateSessionSummaryDraft,
    setPrivateSessionSummaryDraft
  ] = useState("");


  const [
    privateObservationDraft,
    setPrivateObservationDraft
  ] = useState("");


  const [
    privateRecommendedActionsDraft,
    setPrivateRecommendedActionsDraft
  ] = useState("");


  const [
    privateNotesLoading,
    setPrivateNotesLoading
  ] = useState(false);


  const [
    privateNotesSaving,
    setPrivateNotesSaving
  ] = useState(false);


  const [
    privateNotesMessage,
    setPrivateNotesMessage
  ] = useState("");


  const [
    privateNotesError,
    setPrivateNotesError
  ] = useState("");

  // Keep track of unsaved private note edits independently of remarks.
  const [privateNotesDirty, setPrivateNotesDirty] = useState(false);


  const [
    privateNotesExists,
    setPrivateNotesExists
  ] = useState(false);


  const [
    privateNotesUpdatedBy,
    setPrivateNotesUpdatedBy
  ] = useState("");


  const [
    privateNotesLoadedFromLegacyProfile,
    setPrivateNotesLoadedFromLegacyProfile
  ] = useState(false);


  const [
    saving,
    setSaving
  ] = useState(false);






  // Keep modal navigation metadata in refs rather than state.
  // This prevents the Schedule -> Counseling Requests flow from
  // creating a render loop while the request modal is opening.
  const reviewReturnPathRef =
    useRef("");


  const handledRequestNavigationRef =
    useRef("");

  // MINDTRACK_V10_SAFE_CLOSE
  const closingRequestInProgressRef = useRef(false);


  function closeRequestReview() {
    if (saving) return;
    const currentStatus = normalizeCounselingRequestStatus(selected?.status);
    const hasChanges = followupNotesDirty || followupRemarksDirty || privateNotesDirty ||
      (reviewEditing && selected && (
        statusDraft !== currentStatus ||
        remarksDraft !== (selected.counselorRemarks || "") ||
        (statusDraft === "Rescheduled" && (rescheduleDate !== selected.date || rescheduleTime !== selected.time))
      ));
    if (hasChanges && !window.confirm("You have unsaved counseling changes. Close without saving?")) return;

    const destination =
      reviewReturnPathRef.current;


    reviewReturnPathRef.current =
      "";


    handledRequestNavigationRef.current =
      "";


    // Prevent URL restoration from reopening this request between state updates.
    closingRequestInProgressRef.current = true;
    setSelected(null);
    setActiveFollowupSessionId("");
    setReviewEditing(false);

    setTransferTargetCounselorId("");

    setStatusDraft("");

    setRemarksDraft("");

    setPrivateCaseHistoryDraft("");

    setPrivateSessionSummaryDraft("");

    setPrivateObservationDraft("");

    setPrivateRecommendedActionsDraft("");

    setPrivateNotesMessage("");

    setPrivateNotesError("");

    setPrivateNotesDirty(false);

    setPrivateNotesExists(false);

    setPrivateNotesUpdatedBy("");

    setPrivateNotesLoadedFromLegacyProfile(false);


    if (destination) {

      navigate(
        destination,
        {
          replace: true
        }
      );
    } else {
      navigate(screenRouteWithParams(location, { request: null }), { replace: true, state: null });
    }
  }


  useEffect(
    () => {

      if (!selected) {
        return undefined;
      }


      const previousOverflow =
        document.body.style.overflow;


      function closeOnEscape(event) {

        if (event.key === "Escape") {
          closeRequestReview();
        }
      }


      document.body.style.overflow =
        "hidden";


      window.addEventListener(
        "keydown",
        closeOnEscape
      );


      return () => {

        document.body.style.overflow =
          previousOverflow;


        window.removeEventListener(
          "keydown",
          closeOnEscape
        );
      };

    },

    [selected, reviewEditing, privateNotesDirty, statusDraft, remarksDraft, rescheduleDate, rescheduleTime]
  );


  useEffect(() => {
    let active = true;
    if (!selected?.id || !selected?.ownerId) {
      setPrivateNotesLoading(false);
      setPrivateNotesExists(false);
      return () => { active = false; };
    }
    if (user.role !== "counselor" || requestIsReadOnly(selected)) {
      setPrivateNotesLoading(false);
      setPrivateNotesExists(false);
      return () => { active = false; };
    }
    setPrivateNotesLoading(true);
    setPrivateNotesMessage("");
    setPrivateNotesError("");
    setPrivateNotesUpdatedBy("");
    setPrivateNotesLoadedFromLegacyProfile(false);
    setPrivateNotesDirty(false);

    async function loadNotes() {
      try {
        const data = await getCounselingNotes(selected.id);
        if (!active) return;
        setPrivateNotesExists(Boolean(data));
        setPrivateCaseHistoryDraft(data?.caseHistory || "");
        setPrivateSessionSummaryDraft(data?.counselingSessionSummary || "");
        setPrivateObservationDraft(data?.counselorObservation || "");
        setPrivateRecommendedActionsDraft(data?.recommendedActions || "");
        setPrivateNotesUpdatedBy(data?.updatedByName || "");
        setPrivateNotesDirty(false);
        setPrivateNotesError("");
      } catch (error) {
        if (!active) return;
        console.error("Unable to load private counseling notes:", error);
        setPrivateNotesError(error?.message || "Unable to load private counseling notes.");
      } finally {
        if (active) setPrivateNotesLoading(false);
      }
    }
    void loadNotes();
    return () => { active = false; };
  }, [selected?.id, selected?.ownerId, user.role, user.id]);


  const requestedRequestId =
    location.state
      ?.requestId ||
    "";


  const requestedFromSchedule =
    location.state
      ?.fromSchedule ===
    true;


  const requestedNavigationKey =
    location.state
      ?.requestNavigationKey ||
    "";


  useEffect(
    () => {

      if (!requestedRequestId || closingRequestInProgressRef.current) {
        return;
      }


      const navigationKey =
        requestedNavigationKey ||
        `${requestedRequestId}:${
          requestedFromSchedule
            ? "schedule"
            : "direct"
        }`;


      if (
        handledRequestNavigationRef.current ===
        navigationKey
      ) {

        return;
      }


      const target =
        enrichedRows.find(
          row =>
            row.id ===
            requestedRequestId
        );


      if (!target) {
        return;
      }


      handledRequestNavigationRef.current =
        navigationKey;


      reviewReturnPathRef.current =
        requestedFromSchedule
          ? "/schedule"
          : "";


      const allowedReviewStatuses = [
        "For review",
        "Scheduled for counseling",
        "Rescheduled",
        "Follow-up Counseling",
        "Follow up Counseling is recommended",
        "Counseling is optional",
        "For referral",
        "Terminated"
      ];


      // Consume the route state before opening the modal so
      // closing the modal cannot re-trigger the same request.
      navigate(
        screenRouteWithParams(location, { request: target.id }),
        {
          replace: true,
          state: null
        }
      );


      setSelected(
        target
      );
      setReviewEditing(false);


      setStatusDraft("");
      setActiveFollowupSessionId("");


      setRemarksDraft(
        target.counselorRemarks ||
        ""
      );

    },

    [
      requestedRequestId,
      requestedFromSchedule,
      requestedNavigationKey,
      enrichedRows,
      navigate,
      location.pathname
    ]
  );


  if (!hasAccess) {

    return (
      <Navigate
        to="/dashboard"
        replace
      />
    );
  }


  function selectRequest(row) {
    closingRequestInProgressRef.current = false;

    navigate(screenRouteWithParams(location, { request: row.id }), { replace: true, state: location.state });
    reviewReturnPathRef.current =
      "";

    handledRequestNavigationRef.current =
      "";

    setSelected(row);
    setReviewEditing(false);

    setTransferTargetCounselorId("");

    const allowedReviewStatuses = [
      "For review",
      "Scheduled for counseling",
      "Rescheduled",
      "Follow-up Counseling",
      "Follow up Counseling is recommended",
      "Counseling is optional",
      "For referral",
      "Terminated"
    ];


    // The saved status remains visible in the case header; review action starts unselected.
    setStatusDraft("");
    setActiveFollowupSessionId("");

    setRemarksDraft(
      row.counselorRemarks ||
      ""
    );
  }


  // Clear the closing guard only AFTER navigation removes the request parameter.
  useEffect(() => {
    if (!requestIdFromUrl) closingRequestInProgressRef.current = false;
  }, [requestIdFromUrl]);

  // Restore only a request present in this counselor/admin's authorized collection.
  // Unsubmitted form drafts and confidential notes are intentionally not persisted.
  useEffect(() => {
    if (!requestIdFromUrl || closingRequestInProgressRef.current || rowsAreLoading(rows) || firstRowsError(rows) || selected?.id === requestIdFromUrl) return;
    const match = enrichedRows.find(row => String(row.id) === requestIdFromUrl);
    if (match) selectRequest(match);
  }, [requestIdFromUrl, rows.length, selected?.id]);

  function transferRequestForConsultation(
    consultationId
  ) {

    return transferRequests.find(
      row =>
        row.consultationId ===
          consultationId &&
        row.status ===
          "Pending approval"
    );
  }


  function canRequestTransfer(row) {

    if (
      user.role !== "counselor" ||
      !row?.id ||
      normalizeCounselingRequestStatus(
        row.status
      ) ===
        "Terminated" ||
      requestIsReadOnly(
        row
      ) ||
      transferRequests.some(transfer =>
        transfer.ownerId === row.ownerId &&
        ["Pending approval", "Approved"].includes(transfer.status)
      )
    ) {

      return false;
    }


    return (
      row.assignedCounselorId ===
      user.id
    );
  }


  async function requestCounselorTransfer(row) {
    if (transferInFlightV37.current) return;
    if (!canRequestTransfer(row)) {
      alert("Only the currently assigned counselor can request an eligible transfer.");
      return;
    }
    const target = transferCounselorOptions.find(item => item.id === transferTargetCounselorId);
    if (!target || target.id === user.id) {
      alert("Choose a different active Guidance Counselor.");
      return;
    }
    const reason = window.prompt(`Why transfer ${row.ownerName || "this student"} to ${target.name || "the selected counselor"}?`);
    if (reason === null) return;
    if (!window.confirm("Send this one-time transfer request? The receiving counselor must approve it.")) return;
    transferInFlightV37.current = true;
    try {
      await submitOneTimeCounselorTransfer(row.ownerId, target.id, reason, row.id);
      setTransferTargetCounselorId("");
      setTransferSuccessV37(true);
    } catch (error) {
      console.error("Firebase counselor transfer request failed:", error);
      alert(error?.message || "Unable to request the transfer.");
    } finally { transferInFlightV37.current = false; }
  }

  async function saveRequestUpdate() {
    if (user.role !== "counselor") {
      alert("Only the assigned Guidance Counselor can update a counseling request.");
      return;
    }
    if (!selected || saving || !reviewEditing || privateNotesLoading) return;
    if (originalSessionLocked) {
      alert("Session 1 is locked because a newer session exists. Use the latest session in Session History.");
      return;
    }
    if (requestIsReadOnly(selected)) {
      alert("Only the currently assigned counselor can update this request.");
      return;
    }
    if (counselingRequestStatusIsLocked(selected, user) && statusDraft !== "Terminated") {
      alert("A terminated counseling request cannot be reopened.");
      return;
    }
    if (!statusDraft && remarksDraft.trim() !== String(selected.counselorRemarks || "").trim()) {
      alert("Select status before updating counselor remarks.");
      return;
    }
    const requestChanges =
      (Boolean(statusDraft) && statusDraft !== normalizeCounselingRequestStatus(selected.status)) ||
      remarksDraft.trim() !== String(selected.counselorRemarks || "").trim() ||
      (statusDraft === "Rescheduled" && (rescheduleDate !== selected.date || rescheduleTime !== selected.time));
    const bookingFollowup = statusDraft === "Follow-up Counseling";
    if ((statusDraft === "Rescheduled" && requestChanges) || bookingFollowup) {
      if (!rescheduleDate || !COUNSELING_TIME_SLOTS.includes(rescheduleTime)) {
        alert("Choose a valid vacant date and time.");
        return;
      }
      if (isPastCounselingDate(rescheduleDate) || isWeekendCounselingDate(rescheduleDate) || counselingHolidayName(rescheduleDate)) {
        alert("Choose a future available weekday that is not a holiday.");
        return;
      }
      if (!bookingFollowup && selected.date === rescheduleDate && selected.time === rescheduleTime) {
        alert("Choose a different date or time to reschedule.");
        return;
      }
      if (studentVacantLoading || studentVacantError) {
        alert("Student vacant time could not be checked. Try again before saving.");
        return;
      }
      if (studentVacantSlots.length > 0 && !isStudentVacantAt(studentVacantSlots, rescheduleDate, rescheduleTime)) {
        alert("The chosen time is outside the student's saved vacant hours. Choose a matching time or ask the student to update their profile.");
        return;
      }
      // Recheck at save time in case the student edited their weekly schedule
      // after the counselor opened this request. This is still advisory:
      // the final appointment must be confirmed directly with the student.
      try {
        const latestVacantSlots = await getCounselingStudentVacantSlots(selected.id);
        if (latestVacantSlots.length > 0 && !isStudentVacantAt(latestVacantSlots, rescheduleDate, rescheduleTime)) {
          alert("The student updated their vacant hours. Choose a matching reschedule time.");
          return;
        }
      } catch (err) {
        alert(err?.message || "Could not verify the student's current vacant hours.");
        return;
      }
    }
    let privateNotesSavedThisAttempt = false;
    try {
      setSaving(true);

      // The footer Save button must also persist edited private notes.
      // Save notes first: if that fails, don't falsely report that all
      // counseling changes were saved.
      if (privateNotesDirty && user.role === "counselor") {
        setPrivateNotesError("");
        setPrivateNotesMessage("");
        await saveCounselingNotes(selected.id, {
          caseHistory: privateCaseHistoryDraft.trim(),
          counselingSessionSummary: privateSessionSummaryDraft.trim(),
          counselorObservation: privateObservationDraft.trim(),
          recommendedActions: privateRecommendedActionsDraft.trim()
        });
        privateNotesSavedThisAttempt = true;
        setPrivateNotesDirty(false);
        setPrivateNotesExists(true);
        setPrivateNotesUpdatedBy(user.name || user.email || "Guidance Counselor");
        setPrivateNotesLoadedFromLegacyProfile(false);
        setPrivateNotesMessage("Private counseling notes saved and verified in MySQL.");
      }

      if (bookingFollowup) {
        // This service creates a separate session; never update the original
        // consultation's date/time or write an unsupported status to it.
        const [hourPart, minutePart, meridiem] = rescheduleTime.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)?.slice(1) || [];
        if (!hourPart) throw new Error("Invalid counseling time.");
        const hour24 = (Number(hourPart) % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0);
        const dbTime = `${String(hour24).padStart(2, "0")}:${minutePart}:00`;
        await bookFollowupSession(selected.id, rescheduleDate, dbTime);
        setCaseSessionsRefresh(v => v + 1);
        // The consultation record does not use Follow-up Counseling as its base status.
        // Leave the case status intact; the new session is stored separately.
        setStatusDraft("");
      } else if (requestChanges) {
        const sessionNumber = await updateCounselingRequest(
          selected.id, statusDraft, remarksDraft,
          statusDraft === "Rescheduled"
            ? { date: rescheduleDate, time: rescheduleTime }
            : {}
        );
        setSelected(current => current && current.id === selected.id
          ? {
              ...current,
              status: statusDraft,
              counselorRemarks: remarksDraft,
              ...(statusDraft === "Rescheduled" ? { date: rescheduleDate, time: rescheduleTime } : {}),
              ...(sessionNumber ? { sessionNumber } : {})
            }
          : current);
      }
      // Do not report success until both Firebase operations complete.
      setReviewEditing(false);
      setStatusDraft("");
      if (requestChanges || privateNotesSavedThisAttempt || bookingFollowup) {
        alert(bookingFollowup ? "Follow-up session booked successfully. The original counseling request remains unchanged." : privateNotesSavedThisAttempt
          ? "Counseling changes and private notes saved successfully."
          : "Counseling request updated successfully.");
      }
    } catch (error) {
      console.error("Counseling request update failed:", error);
      const failureMessage = error?.message || "Unable to save counseling changes.";
      if (privateNotesDirty && !privateNotesSavedThisAttempt) {
        setPrivateNotesError(failureMessage);
      }
      alert(privateNotesSavedThisAttempt
        ? `Private counseling notes were saved, but the request update failed: ${failureMessage}`
        : failureMessage);
    } finally {
      setSaving(false);
    }
  }


  const requestManagementSources =
    isSuperAdmin
      ? [
          departmentConsultations,
          assessmentRows,
          counselors,
          transferRequests
        ]
      : [
          departmentConsultations,
          assignedConsultations,
          assessmentRows,
          counselors,
          transferRequests
        ];


  const requestManagementLoading =
    rowsAreLoading(
      ...requestManagementSources
    );


  const requestManagementError =
    firstRowsError(
      ...requestManagementSources
    );


  if (requestManagementLoading) {

    return (
      <>
        <PageTitle
          title="Counseling Requests"
          subtitle="Review, update, and manage counseling requests."
        />

        <section className="panel">
          <Empty
            text="Loading counseling requests..."
          />
        </section>
      </>
    );
  }


  if (requestManagementError) {

    return (
      <>
        <PageTitle
          title="Counseling Requests"
          subtitle="Review, update, and manage counseling requests."
        />

        <div className="error-box">
          {requestManagementError}
        </div>
      </>
    );
  }


  return (

    <>

      <PageTitle

        title="Counseling Requests"

        subtitle={
          isSuperAdmin
            ? "Review counseling requests from all departments."
            : `Review counseling requests for ${user.department}.`
        }

      />


      {transferSuccessV37 && <TransferSuccessDialog onDismiss={() => setTransferSuccessV37(false)} />}
      <section className="panel counselor-filter-panel counseling-requests-unified-panel">

        <div className="counselor-filter-heading">

          <div>

            <h2>
              Pending Counseling Requests
            </h2>

            <p>
              {isSuperAdmin
                ? "Review requests needing action. Urgent safety-related concerns are placed first; filter by college, program, status, or urgency."
                : "Review requests needing action. Urgent safety-related concerns are placed first; filter by program, status, or urgency."}
            </p>

          </div>


          <span className="counselor-filter-count">
            {
              actionableRequestRows.length
            }
            {" "}
            pending request
            {
              actionableRequestRows.length ===
                1
                ? ""
                : "s"
            }
          </span>

        </div>


        <div
          className={
            isSuperAdmin
              ? "counselor-filter-grid four-columns"
              : "counselor-filter-grid three-columns"
          }
        >

          {isSuperAdmin && (

            <label>

              College / Office

              <select
                value={collegeFilter}
                onChange={
                  event => {

                    setCollegeFilter(
                      event.target.value
                    );

                    setProgramFilter(
                      "all"
                    );
                  }
                }
              >

                <option value="all">
                  All colleges / offices
                </option>

                {requestCollegeOptions.map(
                  college => (

                    <option
                      key={college}
                      value={college}
                    >
                      {college}
                    </option>

                  )
                )}

              </select>

            </label>

          )}


          <label>

            Program

            <select
              value={programFilter}
              onChange={
                event =>
                  setProgramFilter(
                    event.target.value
                  )
              }
            >

              <option value="all">
                All programs
              </option>

              {requestProgramOptions.map(
                program => (

                  <option
                    key={program}
                    value={program}
                  >
                    {program}
                  </option>

                )
              )}

            </select>

          </label>


          <label>

            Request Status

            <select
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
            >
              <option value="all">All statuses</option>

              {requestStatusOptions.map(status => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

          </label>


          <label>
            Counseling Urgency
            <select
              value={urgencyFilter}
              onChange={event => setUrgencyFilter(event.target.value)}
            >
              <option value="all">All urgency levels</option>
              <option value="Urgent">For urgent counseling</option>
              <option value="Standard">For counseling</option>
            </select>
          </label>

        </div>

        <div className="counseling-urgency-legend" aria-label="Counseling urgency color legend">
          {COUNSELING_URGENCY_LEGEND.map(item => (
            <div key={item.level} className="counseling-urgency-legend-item">
              <span className={`counseling-urgency-dot ${item.level.toLowerCase()}`} aria-hidden="true" />
              <strong>{counselingUrgencyLabel(item.level)}</strong>
              <span>{item.description}</span>
            </div>
          ))}
        </div>

      <div className="counseling-request-list-panel" style={{ marginTop: 24 }}>




        {groupedRequestUsers.length === 0

          ? (

            <Empty
              text={statusFilter === "all"
                ? "No pending counseling requests requiring review."
                : "No requests matching these filters require action."}
            />

          )

          : (

            <div className="counseling-request-user-grid">

              {groupedRequestUsers.map(
                group => (

                  <article
                    className="counseling-request-user-card"
                    key={
                      group.ownerId
                    }
                  >

                    <div className="counseling-request-user-main">

                      <div className="counseling-request-user-title-row">
                        <strong>
                          {
                            group.ownerName ||
                            "User"
                          }
                        </strong>
                        <span className={`counseling-urgency-badge ${(group.rows?.[0]?.urgencyLevel || counselingUrgencyForConcern(group.rows?.[0]?.category)).toLowerCase()}`}>
                          {counselingUrgencyLabel(group.rows?.[0]?.urgencyLevel || counselingUrgencyForConcern(group.rows?.[0]?.category))}
                        </span>
                      </div>


                      <div className="counseling-request-user-meta">

                        <span>
                          {
                            counselingUserRoleLabel(
                              group.role
                            )
                          }
                        </span>


                        {group.program && (

                          <>

                            <span aria-hidden="true">
                              ·
                            </span>

                            <span>
                              {
                                counselorProgramLabel(
                                  group.program
                                )
                              }
                            </span>

                          </>

                        )}

                      </div>

                    </div>


                    <button
                      type="button"
                      className="secondary-button"
                      onClick={
                        () => {

                          const newestRequest =
                            group.rows?.[0] ||
                            null;


                          if (
                            newestRequest
                          ) {

                            selectRequest(
                              newestRequest
                            );
                          }
                        }
                      }
                    >
                      View counseling request
                    </button>

                  </article>

                )
              )}

            </div>

          )
        }

      </div>
      </section>


      {/* Historical records remain accessible; active scheduled sessions belong in Schedule and User Profiles. */}
      {(() => {
        const historicalRows = filteredRequestRows.filter(row => counselingRequestIsTerminal(row.status));
        return <>
          <section className="panel counseling-request-list-panel" style={{marginTop:20}}>
            <div className="counseling-request-list-heading">
              <div><h2>Counseling History</h2>
                <p>Terminated counseling requests remain available as historical records.</p></div>
              <span className="counselor-filter-count">{historicalRows.length} records</span>
            </div>
            {historicalRows.length === 0 ? <Empty text="No terminated counseling requests." /> :
              <div className="counseling-request-user-grid">
                {(() => {
                  const groups = new Map();
                  [...historicalRows].sort(newestRecordFirst).forEach(row => {
                    const key = row.ownerId || row.ownerName || row.id;
                    if (!groups.has(key)) groups.set(key, { key, name: row.ownerName || "User", rows: [] });
                    groups.get(key).rows.push(row);
                  });
                  return [...groups.values()].map(group => (
                    <article className="counseling-request-user-card" key={group.key}>
                      <div className="counseling-request-user-main">
                        <strong>{group.name}</strong>
                        <div className="counseling-request-user-meta">
                          <span>{group.rows.length} terminated counseling {group.rows.length === 1 ? "request" : "requests"}</span>
                          <span aria-hidden="true">·</span>
                          <span>Latest: {group.rows[0]?.date || "Date unavailable"}</span>
                        </div>
                      </div>
                      <button type="button" className="secondary-button"
                        onClick={() => { closingHistoryIdV19Ref.current = ""; setSelected(null); navigate(screenRouteWithParams(location, { request: null, history: group.rows[0].id }), { replace: true, state: null }); setExpandedCounselingHistoryStudent(group.key); }}>
                        View history
                      </button>
                    </article>
                  ));
                })()}
              </div>}
          </section>
        </>;
      })()}

      {expandedCounselingHistoryStudent != null && !selected && (() => {
        const studentRequests = filteredRequestRows.filter(row => counselingRequestIsTerminal(row.status))
          .filter(row => (row.ownerId || row.ownerName || row.id) === expandedCounselingHistoryStudent)
          .sort(newestRecordFirst);
        const studentName = studentRequests[0]?.ownerName || "Student";
        return createPortal(
          <div className="mindtrack-history-screen-backdrop" role="dialog" aria-modal="true" aria-label={`Counseling history for ${studentName}`} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(11, 23, 50, 0.58)",overflowY:"auto",display:"flex",alignItems:"center",justifyContent:"center",padding:"24px"}} onMouseDown={(event) => { if (event.target === event.currentTarget) closeCounselingHistory(); }}>
            <section className="mindtrack-history-screen" style={{width:"min(1100px, 100%)",maxHeight:"min(90vh, 900px)",overflowY:"auto",background:"#f2f7fd",borderRadius:18,padding:"20px",boxSizing:"border-box",boxShadow:"0 22px 80px rgba(0,0,0,.28)"}}>
              <header className="mindtrack-history-screen-header" style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",flexWrap:"wrap",gap:20,padding:"24px 28px",background:"#fff",border:"1px solid #dbe4f1",borderRadius:16,marginBottom:20}}>
                <div>
                  <span className="mindtrack-history-eyebrow">COUNSELING HISTORY</span>
                  <h2>{studentName}</h2>
                  <p>Previous counseling sessions — latest first. Historical records are read-only.</p>
                </div>
                <button type="button" className="secondary-button" onClick={closeCounselingHistory}>
                  Close History
                </button>
              </header>
              <div className="mindtrack-history-screen-body" style={{background:"#fff",border:"1px solid #dbe4f1",borderRadius:16,padding:"24px 28px"}}>
                <div className="mindtrack-history-screen-count">{studentRequests.length} previous {studentRequests.length === 1 ? "session" : "sessions"}</div>
                {studentRequests.map((row, index) => (
                  <article key={row.id} className="mindtrack-history-screen-request" style={{display:"flex",alignItems:"center",justifyContent:"space-between",flexWrap:"wrap",gap:16,border:"1px solid #dbe4f1",borderRadius:12,padding:18,marginBottom:12,background:"#f8fbff"}}>
                    <div>
                      <strong>Session {studentRequests.length - index} — {row.category || "Counseling concern"}</strong>
                      <p>{row.date || "Date unavailable"} · {normalizeCounselingRequestStatus(row.status)}</p>
                    </div>
                    <button type="button" className="secondary-button" onClick={() => selectRequest(row)}>View session</button>
                  </article>
                ))}
              </div>
            </section>
          </div>,
          document.body
        );
      })()}

      {selected && (

        <div

          className="review-request-modal-backdrop"

          role="presentation"

          onMouseDown={
            event => {

              if (
                event.target ===
                event.currentTarget
              ) {

                closeRequestReview();
              }
            }
          }

        >

          <section

            className={isSuperAdmin ? "review-request-modal superadmin-counseling-review-modal" : "review-request-modal"}

            role="dialog"

            aria-modal="true"

            aria-label={
              `Review counseling request for ${
                selected.ownerName ||
                "user"
              }`
            }

          >

            <header className="review-request-modal-header">

              <div>

                <p className="review-request-modal-eyebrow">
                  Counseling Request
                </p>

                <div className="review-request-modal-title-row">

                  <h2>
                    {
                      selected.ownerName ||
                      "User"
                    }
                  </h2>

                  <span className="status">
                    {
                      selectedCounselingDisplayStatus
                    }
                  </span>

                </div>

                <p className="review-request-modal-subtitle">
                  {isSuperAdmin
                    ? "View request details and student-facing counselor remarks. Private counseling notes are restricted to assigned counselors."
                    : "Review the request details, update the status, and add counselor remarks."}
                </p>

              </div>


              <div className="review-request-modal-header-actions">
                {selected.ownerId && assessmentRows.some(a => a.ownerId === selected.ownerId) && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => navigate("/cases", {
                      state: {
                        assessmentOwnerId: selected.ownerId,
                        returnToCounseling: { requestId: selected.id }
                      }
                    })}
                  >
                    View Assessment Results
                  </button>
                )}




                <button

                  type="button"

                  className="review-request-close-button"

                  onClick={(event) => { event.preventDefault(); event.stopPropagation(); closeRequestReview(); }}

                  aria-label="Close counseling request review"

                  title="Close"

                >
                  ×
                </button>

              </div>

            </header>


            <div className={`review-request-modal-body ${caseSessions.length > 0 && user.role === "counselor" && !showInitialSessionDetails ? "mindtrack-session-overview" : ""}`}>

              {isSuperAdmin && (
                <section className="review-request-modal-card" aria-label="Read-only session and follow-up history" style={{gridColumn:"1 / -1"}}>
                  <h3>Counseling Session History — Read-only</h3>
                  <p>Only counseling status and counselor remarks are displayed. Private counseling notes are not accessible.</p>
                  <button type="button" className="secondary-button"
                    onClick={()=>setShowInitialSessionDetails(value=>!value)}>
                    {showInitialSessionDetails ? `Hide Session ${selectedRequestOrdinal} and follow-ups` : `View Session ${selectedRequestOrdinal} and follow-ups`}
                  </button>
                  {showInitialSessionDetails && <div style={{display:"grid",gap:10,marginTop:12}}>
                    <article className="mindtrack-session-card" aria-label={`Session ${selectedRequestOrdinal}`}>
                      <strong>Session {selectedRequestOrdinal}</strong>
                      <p><strong>Counseling status:</strong> {normalizeCounselingRequestStatus(selected.status)||'Pending approval'}</p>
                      <p><strong>Counselor remarks:</strong> {selected.counselorRemarks||'No counselor remarks recorded.'}</p>
                    </article>
                    {caseSessionsLoading && <p>Loading follow-up sessions…</p>}
                    {caseSessionsError && <p role="alert">{caseSessionsError}</p>}
                    {!caseSessionsLoading && !caseSessionsError && caseSessions.length===0 && <p>No follow-up sessions recorded.</p>}
                    {caseSessions.map(session=><article key={session.id} className="mindtrack-session-card">
                      <strong>{followupSessionLabel(session.sessionNumber)}</strong>
                      <p><strong>Counseling status:</strong> {session.status||'Scheduled'}</p>
                      <p><strong>Counselor remarks:</strong> {session.remarks||session.counselorRemarks||'No counselor remarks recorded.'}</p>
                    </article>)}
                  </div>}
                </section>
              )}
              {user.role === "counselor" && !requestIsReadOnly(selected) && (
                <WalkInCounselingHistory key={selected.id} studentId={selected.ownerId} consultationId={selected.id} />
              )}

              {caseSessions.length > 0 && user.role === "counselor" && (
                <div className="mindtrack-session-intro">
                  <div><strong>Counseling sessions</strong><p>Select a session to review its details and counseling notes.</p></div>
                  <span>{caseSessions.length + 1} sessions</span>
                </div>
              )}
                                {user.role === "counselor" && !requestIsReadOnly(selected) && (
                    <section className="review-request-modal-card mindtrack-session-history" style={{gridColumn:"1 / -1"}}>
                      <div className="mindtrack-session-history-header">
                        <strong>Counseling Session History</strong>
                        <button type="button" className="secondary-button" style={{padding:"8px 14px",borderRadius:10}} onClick={() => setCaseSessionsRefresh(v => v + 1)} disabled={caseSessionsLoading}>
                          Refresh Sessions
                        </button>
                      </div>
                      <div className="mindtrack-session-card">
                        <div className="mindtrack-session-card-top"><strong>Session {selectedRequestOrdinal} — Initial Counseling</strong><span>Historical record</span></div>
                        <div>{selected.scheduledDate || selected.date || "Date pending"} · {selected.scheduledTime || selected.time || "Time pending"}</div>
                        <div style={{marginTop:8}}>
                          <button type="button" className="secondary-button" onClick={() => setShowInitialSessionDetails(value => !value)}>
                            {showInitialSessionDetails ? "Hide Session 1 Details" : "View Session 1"}
                          </button>
                        </div>
                        <div style={{ marginTop: 6, fontSize: 12, opacity: 0.8 }}>
                          {originalSessionLocked ? "Read-only — click View Session 1 to review saved details and notes." : "Current initial session — use the original Counselor Review below to edit."}
                        </div>
                      </div>
                      {caseSessionsLoading ? <p>Loading sessions...</p> : caseSessionsError ? (
                        <p role="alert">{caseSessionsError}</p>
                      ) : caseSessions.length ? (
                        <div className="mindtrack-followup-grid">
                          {caseSessions.map(session => (
                            <div key={session.id} className="mindtrack-session-card">
                              <div className="mindtrack-session-card-top"><strong>{followupSessionLabel(session.sessionNumber)}</strong><span>{session.status || "Scheduled"}</span></div>
                              <div>{session.date || "Date pending"} · {session.time || "Time pending"}</div>
                              <div style={{display:"flex",gap:8,marginTop:10,flexWrap:"wrap"}}>
                                <button type="button" className="secondary-button" style={{padding:"8px 14px",borderRadius:10}} disabled={followupNotesSaving}
                                  onClick={() => {setFollowupNotesMode("view");setActiveFollowupSessionId(session.id);}}>View</button>
                                <button type="button" className="primary-button" style={{padding:"8px 14px",borderRadius:10}} disabled={followupNotesSaving || caseSessionsLoading || Boolean(caseSessionsError) || Number(session.sessionNumber) !== latestFollowupNumber || session.status?.trim().toLowerCase() === "terminated" || requestIsReadOnly(selected)}
                                  title={Number(session.sessionNumber) !== latestFollowupNumber ? "Previous session is locked" : "Edit latest session"}
                                  onClick={() => {setFollowupNotesMode("edit");setActiveFollowupSessionId(session.id);}}>Edit</button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p style={{ marginTop: 8 }}>No separate follow-up sessions recorded yet. The original consultation is retained above.</p>
                      )}
                    </section>
                  )}

              {(user.role !== "counselor" || caseSessions.length === 0 || showInitialSessionDetails) && (
                <>
              <section className="review-request-modal-card">

                <h3>
                  Request Details
                </h3>


                <div className="review-request-detail-grid">

                  <div className="review-request-detail-item">

                    <span>
                      Concern
                    </span>

                    <strong>
                      {
                        selected.category ||
                        "Not provided"
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item">

                    <span>
                      College / Office
                    </span>

                    <strong>
                      {
                        selected.department ||
                        "Not provided"
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item">

                    <span>
                      Program
                    </span>

                    <strong>
                      {
                        counselorProgramLabel(
                          selected.program
                        )
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item">

                    <span>
                      Latest Assessment Severity
                    </span>

                    <strong>
                      {
                        selected.priority ||
                        "No Assessment"
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item">
                    <span>Counseling Urgency</span>
                    <strong>
                      <span className={`counseling-urgency-badge ${(selected.urgencyLevel || counselingUrgencyForConcern(selected.category)).toLowerCase()}`}>
                        {counselingUrgencyLabel(selected.urgencyLevel || counselingUrgencyForConcern(selected.category))}
                      </span>
                    </strong>
                  </div>


                  <div className="review-request-detail-item">
                    <span>Preferred Counselor</span>
                    <strong>
                      {selected.preferredCounselorName || selected.assignedCounselorName || "Not provided"}
                    </strong>
                  </div>


                  <div className="review-request-detail-item">

                    <span>
                      Mode
                    </span>

                    <strong>
                      {
                        selected.mode ||
                        "Not provided"
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item">

                    <span>
                      Preferred Schedule
                    </span>

                    <strong>
                      {
                        selected.date ||
                        "No date"
                      }

                      {" · "}

                      {
                        selected.time ||
                        "No time"
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item">

                    <span>
                      Counseling Session
                    </span>

                    <strong>
                      {
                        selected.sessionNumber
                          ? `Session ${selected.sessionNumber}`
                          : "Not numbered yet"
                      }
                    </strong>

                  </div>


                  <div className="review-request-detail-item full">

                    <span>
                      Details
                    </span>

                    <strong className="review-request-details-text">
                      {
                        selected.message ||
                        "No additional details."
                      }
                    </strong>

                  </div>





                </div>

              </section>


              <section className="review-request-modal-card review-request-update-card">

                <h3>
                  {isSuperAdmin ? "Counselor Review — Read-only" : "Counselor Review"}
                </h3>

                {isSuperAdmin && (
                  <p className="notice">Super Admin may review counseling details, status and remarks, but only the assigned counselor may edit them.</p>
                )}

                {!isSuperAdmin && requestIsReadOnly(
                  selected
                ) && (

                  <div className="notice">
                    Read-only record: this counseling request was transferred to another counselor. You can review the existing information, but you cannot change the status or counselor remarks.
                  </div>

                )}


                {counselingRequestStatusIsLocked(
                  selected,
                  user
                ) && (

                  <div className="notice counseling-terminated-lock-notice">
                    <strong>
                      Terminated counseling request
                    </strong>
                    <p>
                      This counseling request has already been concluded. Its
                      status is locked and can no longer be changed. Existing
                      counselor documentation may still be reviewed.
                    </p>
                  </div>

                )}


                <label>

                  Status

                  <select

                    value={
                      statusDraft || selectedCounselingDisplayStatus || ""
                    }

                    disabled={
                      !reviewEditing ||
                      requestIsReadOnly(
                        selected
                      ) ||
                      counselingRequestStatusIsLocked(
                        selected,
                        user
                      )
                    }

                    onChange={
                      e =>
                        setStatusDraft(
                          e.target.value
                        )
                    }

                  >
                    <option value="" disabled>Select status</option>
                    {selectedCounselingDisplayStatus &&
                      !["Scheduled for counseling", "Rescheduled", "Follow-up Counseling", "For referral", "Terminated"].includes(selectedCounselingDisplayStatus) && (
                        <option value={selectedCounselingDisplayStatus}>{selectedCounselingDisplayStatus}</option>
                      )}

                    <option>
                      Scheduled for counseling
                    </option>

                    <option>
                      Rescheduled
                    </option>

                    <option>
                      Follow-up Counseling
                    </option>

                    <option>
                      For referral
                    </option>

                    <option>
                      Terminated
                    </option>

                  </select>
                  {statusDraft === "Counseling is optional" && (
                    <p className="profile-note" role="note">
                      Counseling is available if the student chooses to continue. This is a counselor review status, not a rejection of the student's request.
                    </p>
                  )}
                  {statusDraft === "For referral" && (
                    <p className="profile-note" role="note">
                      Further support or another service is recommended. Record the destination and next steps in counselor remarks. Selecting this status does not automatically submit a referral record.
                    </p>
                  )}

                </label>


                {["Rescheduled", "Follow-up Counseling"].includes(statusDraft) && (
                  <fieldset className="counseling-reschedule-fields" disabled={!reviewEditing || requestIsReadOnly(selected)}>
                    <p><strong>{statusDraft === "Follow-up Counseling" ? "New follow-up session schedule" : "New appointment schedule"}</strong></p>
                    <label>New date</label>
                    <CounselingDatePicker
                      value={rescheduleDate}
                      onChange={date => {
                        setRescheduleDate(date);
                        setRescheduleTime("");
                      }}
                    />
                    <label>
                      New time
                      <select
                        value={rescheduleTime}
                        onChange={event => setRescheduleTime(event.target.value)}
                        disabled={requestIsReadOnly(selected) || studentVacantLoading || Boolean(studentVacantError)}
                        required
                      >
                        <option value="">Choose available time</option>
                        {COUNSELING_TIME_SLOTS.map(time => (
                          <option
                            key={time}
                            value={time}
                            disabled={studentVacantSlots.length > 0 &&
                              !isStudentVacantAt(studentVacantSlots, rescheduleDate, time)}
                          >
                            {time}{studentVacantSlots.length > 0 &&
                              !isStudentVacantAt(studentVacantSlots, rescheduleDate, time)
                                ? " — outside student vacant hours" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="notice student-reschedule-availability" role="status">
                      {studentVacantLoading
                        ? "Checking the student's saved vacant time..."
                        : studentVacantError
                          ? `Cannot check student vacant time: ${studentVacantError}`
                          : studentVacantSlots.length === 0
                            ? "The student has not saved weekly vacant hours. Confirm the proposed time directly with the student before saving."
                            : `The student has ${studentVacantSlots.length} saved weekly vacant slots. Only matching hours can be selected. Confirm the exact date with the student before finalizing.`}
                    </p>
                  </fieldset>
                )}

                <label>

                  Counselor remarks / instructions
                  <span className="review-field-visibility-note">
                    {isSuperAdmin
                      ? "Read-only: only the assigned Guidance Counselor may edit remarks. Private counseling notes are not shown."
                      : "Visible to the student. Use Private Counseling Notes below for counselor-only documentation."}
                  </span>

                  <textarea

                    rows="9"

                    value={
                      remarksDraft
                    }

                    readOnly={
                      !reviewEditing || requestIsReadOnly(selected)
                    }
                    aria-readonly={isSuperAdmin || !reviewEditing || requestIsReadOnly(selected)}
                    disabled={isSuperAdmin}

                    onChange={
                      e =>
                        setRemarksDraft(
                          e.target.value
                        )
                    }

                    placeholder="Add remarks or instructions for the user."

                  />

                </label>

              </section>


              {user.role === "counselor" && (
              <section
                className="review-request-modal-card private-counseling-notes-card"
              >

                <h3>
                  Private Counseling Notes
                </h3>


                <p
                  style={{
                    marginTop:
                      0,

                    color:
                      "#667085",

                    lineHeight:
                      1.5
                  }}
                >
                  These notes are accessible only to the currently assigned
                  Guidance Counselor. They are not shown on the Student,
                  Teaching, Non-teaching, or Super Admin side.
                </p>


                {privateNotesUpdatedBy && (

                  <div
                    className="notice"
                    style={{
                      marginTop:
                        "10px",

                      marginBottom:
                        "12px"
                    }}
                  >
                    <strong>
                      Existing counselor documentation
                    </strong>

                    <br />

                    Last documented by:
                    {" "}
                    <strong>
                      {
                        privateNotesUpdatedBy
                      }
                    </strong>

                    {privateNotesLoadedFromLegacyProfile && (
                      <>
                        <br />
                        These notes were carried over from the user's earlier
                        counseling profile so the receiving counselor can review
                        the previous counselor's documentation.
                      </>
                    )}
                  </div>

                )}


                {privateNotesLoading

                  ? (

                    <Empty
                      text="Loading private counseling notes..."
                    />

                  )

                  : (

                    <>

                      <div className="private-counseling-notes-grid">

                        <label className="private-counseling-note-field">
                          Case History

                          <textarea
                            rows="6"
                            value={
                              privateCaseHistoryDraft
                            }
                            readOnly={
                              !reviewEditing || requestIsReadOnly(selected)
                            }
                            onChange={
                              event => {
                                setPrivateCaseHistoryDraft(event.target.value);
                                setPrivateNotesDirty(true);
                                setPrivateNotesMessage("");
                              }
                            }
                            placeholder="Record relevant case background, previous concerns, and important case developments."
                          />
                        </label>


                        <label className="private-counseling-note-field">
                          Summary of Counseling Session

                          <textarea
                            rows="6"
                            value={
                              privateSessionSummaryDraft
                            }
                            readOnly={
                              !reviewEditing || requestIsReadOnly(selected)
                            }
                            onChange={
                              event => {
                                setPrivateSessionSummaryDraft(event.target.value);
                                setPrivateNotesDirty(true);
                                setPrivateNotesMessage("");
                              }
                            }
                            placeholder="Summarize the important concerns, discussion, interventions, and session outcome."
                          />
                        </label>


                        <label className="private-counseling-note-field">
                          Counselor's Observation

                          <textarea
                            rows="6"
                            value={
                              privateObservationDraft
                            }
                            readOnly={
                              !reviewEditing || requestIsReadOnly(selected)
                            }
                            onChange={
                              event => {
                                setPrivateObservationDraft(event.target.value);
                                setPrivateNotesDirty(true);
                                setPrivateNotesMessage("");
                              }
                            }
                            placeholder="Record relevant professional observations from the counseling interaction."
                          />
                        </label>


                        <label className="private-counseling-note-field">
                          Recommended Actions

                          <textarea
                            rows="6"
                            value={
                              privateRecommendedActionsDraft
                            }
                            readOnly={
                              !reviewEditing || requestIsReadOnly(selected)
                            }
                            onChange={
                              event => {
                                setPrivateRecommendedActionsDraft(event.target.value);
                                setPrivateNotesDirty(true);
                                setPrivateNotesMessage("");
                              }
                            }
                            placeholder="Record follow-up steps, referrals, case actions, or other recommendations."
                          />
                        </label>

                      </div>


                      {privateNotesDirty && (
                        <p role="status" style={{ color: "#9a6700", marginTop: "12px" }}>
                          Unsaved private notes. Click Save below to store the changes.
                        </p>
                      )}

                      {privateNotesMessage && (

                        <div
                          className="success-box"
                          style={{
                            marginTop:
                              "12px"
                          }}
                        >
                          {
                            privateNotesMessage
                          }
                        </div>

                      )}


                      {privateNotesError && (

                        <div
                          className="error-box"
                          style={{
                            marginTop:
                              "12px"
                          }}
                        >
                          {
                            privateNotesError
                          }
                        </div>

                      )}




                    </>

                  )
                }

              </section>
              )}


                </>
              )}

              {caseSessions.length > 0 && user.role === "counselor" && !showInitialSessionDetails ? (
                <div className="mindtrack-overview-actions">
                  <button type="button" className="secondary-button" onClick={closeRequestReview}>Close</button>
                </div>
              ) : <div className="review-request-workflow-footer">

                {canRequestTransfer(
                  selected
                ) && (

                  <div className="counselor-transfer-target-panel">

                    <label>

                      Transfer to

                      <select
                        value={
                          transferTargetCounselorId
                        }
                        onChange={
                          event =>
                            setTransferTargetCounselorId(
                              event.target.value
                            )
                        }
                      >

                        <option value="">
                          Choose a Guidance Counselor
                        </option>


                        {transferCounselorOptions
                          .filter(
                            counselor =>
                              counselor.id !==
                                user.id
                          )
                          .sort(
                            (
                              first,
                              second
                            ) =>
                              String(
                                first.name ||
                                ""
                              ).localeCompare(
                                String(
                                  second.name ||
                                  ""
                                )
                              )
                          )
                          .map(
                            counselor => (

                              <option
                                key={
                                  counselor.id
                                }
                                value={
                                  counselor.id
                                }
                              >
                                {
                                  counselor.name ||
                                  "Guidance Counselor"
                                }
                                {
                                  counselor.department
                                    ? ` — ${counselor.department}`
                                    : ""
                                }
                              </option>

                            )
                          )
                        }

                      </select>

                    </label>


                    <button
                      type="button"
                      className="transfer-user-button"
                      disabled={
                        !transferTargetCounselorId
                      }
                      onClick={
                        () =>
                          requestCounselorTransfer(
                            selected
                          )
                      }
                    >
                      Transfer user
                    </button>

                  </div>

                )}


                {transferRequestForConsultation(
                  selected.id
                ) && (

                  <div
                    style={{
                      display:
                        "flex",

                      alignItems:
                        "center",

                      gap:
                        "10px",

                      flexWrap:
                        "wrap"
                    }}
                  >

                    <span className="transfer-pending-label">
                      Transfer awaiting acceptance by the selected counselor
                    </span>




                  </div>

                )}


                <div className="review-request-modal-actions counseling-review-edit-actions">
                  {!isSuperAdmin && (<div className="counseling-counselor-only-actions" style={{ display: "contents" }}>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={isSuperAdmin || reviewEditing || saving || privateNotesLoading || originalSessionLocked || caseSessionsLoading || Boolean(caseSessionsError) || requestIsReadOnly(selected)}
                    onClick={() => {
                      setStatusDraft(normalizeCounselingRequestStatus(selected?.status) || "");
                      setReviewEditing(true);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={!reviewEditing || saving || privateNotesLoading || originalSessionLocked || caseSessionsLoading || Boolean(caseSessionsError) || requestIsReadOnly(selected)}
                    onClick={saveRequestUpdate}
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                  </div>)}
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={saving}
                    onClick={closeRequestReview}
                  >
                    Close
                  </button>
                </div>

              </div>}

            </div>

          </section>

          {user.role === "counselor" && activeFollowupSessionId &&
            caseSessions.some(item => item.id === activeFollowupSessionId) && (
            <div role="presentation" onMouseDown={event => {
              if (event.target === event.currentTarget && !followupNotesSaving && !followupNotesDirty && !followupRemarksDirty && !followupStatusDirty) setActiveFollowupSessionId("");
            }} style={{position:"fixed",inset:0,zIndex:11000,background:"rgba(12,24,48,.68)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
              <section className="mt23-followup-dialog" role="dialog" aria-modal="true" aria-label="Counseling session details"
                style={{background:"white",color:"#17243b",width:"min(760px,100%)",maxHeight:"90vh",overflowY:"auto",borderRadius:16,padding:24,boxShadow:"0 20px 70px #0005"}}>
                <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"start"}}>
                  <div>
                    <h2 style={{margin:0}}>{followupSessionLabel(caseSessions.find(item=>item.id===activeFollowupSessionId)?.sessionNumber)}</h2>
                    <p style={{marginTop:6}}>
                      {caseSessions.find(item=>item.id===activeFollowupSessionId)?.date} · {caseSessions.find(item=>item.id===activeFollowupSessionId)?.time}
                    </p>
                  </div>

                </div>
                <div style={{display:"flex",gap:8,marginBottom:16}}>
                  <button type="button" className={followupNotesMode === "view" ? "primary-button" : "secondary-button"} style={{borderRadius:10,padding:"9px 16px"}} onClick={()=>setFollowupNotesMode("view")} disabled={followupNotesSaving}>View Notes</button>
                  <button type="button" className={followupNotesMode === "edit" ? "primary-button" : "secondary-button"} style={{borderRadius:10,padding:"9px 16px"}} onClick={()=>setFollowupNotesMode("edit")} disabled={followupNotesSaving || !activeFollowupIsLatest || caseSessionsLoading || Boolean(caseSessionsError) || activeFollowupTerminated || requestIsReadOnly(selected)}>Edit Session</button>
                </div>
                {activeFollowupTerminated && <p className="mt23-followup-readonly" role="status" style={{background:"#f1f5f9",padding:10,borderRadius:8}}>Terminated session — status, remarks and private notes are read-only.</p>}
                {!activeFollowupIsLatest && <p className="mt23-followup-readonly" role="status" style={{background:"#f1f5f9",padding:10,borderRadius:8}}>Previous session — read-only. Only the latest counseling session can be edited.</p>}
                {followupNotesLoading ? <p>Loading session notes...</p> : (
                  <div style={{display:"grid",gap:14}}>
                    <div className="mt23-followup-status" style={{padding:"14px",background:"#f0f5fc",borderRadius:12,border:"1px solid #dbe6f6",display:"grid",gap:10}}>
                      <label style={{display:"grid",gap:6,fontWeight:600}}>Session Status
                        <select value={followupStatus} disabled={followupNotesMode!=="edit" || followupNotesSaving || activeFollowupTerminated}
                          onChange={e=>{setFollowupStatus(e.target.value);setFollowupStatusDirty(true);setFollowupNotesMessage("");}}
                          style={{padding:10,borderRadius:9,border:"1px solid #cbd5e1"}}>
                          <option value="">Select status</option>
                          {['Scheduled for counseling','Rescheduled','Follow-up Counseling','For referral','Terminated'].map(s=><option key={s} value={s}>{s}</option>)}
                        </select>
                      </label>
                      {["Rescheduled", "Follow-up Counseling"].includes(followupStatus) && followupNotesMode === "edit" && <div style={{display:"grid",gap:8}}>
                        <strong>{followupStatus === "Follow-up Counseling" ? "Next follow-up session schedule" : "New session schedule"}</strong>
                        <CounselingDatePicker value={followupDate} onChange={date=>{setFollowupDate(date);setFollowupTime("");}} />
                        <select value={followupTime} disabled={followupVacantLoading || Boolean(followupVacantError)}
                          onChange={e=>setFollowupTime(e.target.value)} style={{padding:10,borderRadius:9}}>
                          <option value="">Choose vacant time</option>
                          {COUNSELING_TIME_SLOTS.map(time=><option key={time} value={time}
                            disabled={followupVacantSlots.length>0 && !isStudentVacantAt(followupVacantSlots,followupDate,time)}>{time}</option>)}
                        </select>
                        <p style={{margin:0,fontSize:12}}>{followupVacantLoading ? "Checking student availability..." : followupVacantError || (followupVacantSlots.length ? "Only the student's saved vacant hours are selectable." : "No saved vacant hours. Confirm with the student.")}</p>
                      </div>}
                      {followupStatus === "Follow-up Counseling" && <p style={{margin:0,fontSize:13}}>
                        Saving will book the next counseling session with the selected vacant schedule. Only the latest session may create another follow-up.
                      </p>}
                    </div>
                    <label style={{display:"grid",gap:6}}>Counselor Remarks / Instructions (student-visible)
                      <textarea rows={3} maxLength={20000} value={followupRemarks}
                        disabled={followupNotesMode!=="edit" || followupNotesSaving || activeFollowupTerminated}
                        onChange={e=>{setFollowupRemarks(e.target.value);setFollowupRemarksDirty(true);setFollowupNotesMessage("");}} />
                    </label>
                    <h3 style={{margin:"8px 0 0"}}>Private Counseling Notes</h3>
                    <p style={{margin:0,fontSize:13}}>Confidential — currently assigned Guidance Counselor only.</p>
                    {[["caseHistory","Case History"],["sessionSummary","Session Summary"],
                      ["observation","Counselor Observation"],["recommendations","Recommendations"]].map(([key,label])=>(
                      <label key={key} style={{display:"grid",gap:6}}>{label}
                        <textarea rows={3} maxLength={20000} value={followupNotes[key]}
                          disabled={followupNotesMode!=="edit" || followupNotesSaving || activeFollowupTerminated}
                          onChange={e=>{setFollowupNotes(v=>({...v,[key]:e.target.value}));setFollowupNotesDirty(true);setFollowupNotesMessage("");}} />
                      </label>
                    ))}
                    {followupNotesError && <p role="alert" style={{color:"#b42318"}}>{followupNotesError}</p>}
                    {followupNotesMessage && <p role="status">{followupNotesMessage}</p>}
                    <div style={{display:"flex",justifyContent:"flex-end",gap:10,flexWrap:"wrap",marginTop:6}}>
                      <button type="button" className="secondary-button" style={{padding:"10px 20px",borderRadius:10}} disabled={followupNotesSaving} onClick={() => {
                        if ((followupNotesDirty || followupRemarksDirty || followupStatusDirty) && !window.confirm("Discard unsaved session changes?")) return;
                        setActiveFollowupSessionId("");
                      }}>Close</button>
                      {followupNotesMode==="edit" && !activeFollowupTerminated && <button type="button" className="primary-button" style={{padding:"10px 20px",borderRadius:10}} onClick={saveFollowupNotes}
                        disabled={followupNotesSaving || followupNotesLoading || (!followupNotesDirty && !followupRemarksDirty && !followupStatusDirty)}>
                        {followupNotesSaving ? "Saving..." : "Save"}
                      </button>}
                    </div>
                  </div>
                )}
              </section>
            </div>
          )}

        </div>

      )}

    </>

  );
}
// ======================================================
// COUNSELOR SCHEDULE
// ======================================================

function Schedule() {

  const { user } =
    useAuth();


  const navigate =
    useNavigate();


  const [scheduleView, setScheduleView] = useState("schedule");
  const [selectedScheduleDate, setSelectedScheduleDate] = useState(null);
  const [calendarMonthOffset, setCalendarMonthOffset] = useState(0);


  const scheduleLocation = useLocation();
  useEffect(() => {
    const date = scheduleDateFromSearch(scheduleLocation.search);
    if (!date) return;
    const today = manilaDateKey();
    const monthOffset = (Number(date.slice(0,4)) - Number(today.slice(0,4))) * 12 + Number(date.slice(5,7)) - Number(today.slice(5,7));
    setScheduleView(user.role === "counselor" && date < today ? "overdue" : "schedule");
    setSelectedScheduleDate(date);
    setCalendarMonthOffset(monthOffset);
  }, [scheduleLocation.search, user.role]);

  const isSuperAdmin =
    user.role ===
    "super_admin";


  const departmentRows =
    useRows(
      "consultations",
      isSuperAdmin
        ? {}
        : {
            department:
              user.department
          }
    );


  const transferredAssignedRows =
    useRows(
      "consultations",
      isSuperAdmin
        ? {
            ownerId:
              "__NO_ACCESS__"
          }
        : {
            assignedCounselorId:
              user.id
          }
    );


  // Inventory appointment rows are private to the current counselor and
  // appear beside normal counseling appointments, not in place of them.
  const inventoryAppointments = useRows("individualInventory", { disabled:isSuperAdmin });

  const pendingTransferRows =
    useRows(
      "transferRequests",
      isSuperAdmin
        ? {
            status:
              "Pending approval"
          }
        : {
            targetCounselorId:
              user.id,

            status:
              "Pending approval"
          }
    );


  const outgoingTransferRows =
    useRows(
      "transferRequests",
      isSuperAdmin
        ? {
            requestedById:
              "__NO_ACCESS__"
          }
        : {
            requestedById:
              user.id,

            status:
              "Pending approval"
          }
    );


  const incomingTransferRequests =
    isSuperAdmin
      ? []
      : pendingTransferRows.filter(
          row =>
            row.status ===
              "Pending approval" &&
            row.targetCounselorId ===
              user.id
        );


  const outgoingTransferRequests =
    isSuperAdmin
      ? []
      : outgoingTransferRows.filter(
          row =>
            row.status ===
              "Pending approval"
        );


  const allPendingTransferRows =
    mergeRowsById(
      pendingTransferRows,
      outgoingTransferRows
    ).filter(
      row =>
        row.status ===
          "Pending approval"
    );


  const pendingTransferByConsultation =
    new Map(
      allPendingTransferRows.map(
        row => [
          row.consultationId,
          row
        ]
      )
    );


  const activeDepartmentRows =
    isSuperAdmin
      ? departmentRows
      : departmentRows.filter(
          row =>
            !row.assignedCounselorId ||
            row.assignedCounselorId ===
              user.id
        );


  const rows =
    isSuperAdmin
      ? departmentRows
      : mergeRowsById(
          activeDepartmentRows,
          transferredAssignedRows,
          inventoryAppointments.filter(row=>row.date && row.time &&
            isConfirmedScheduleStatus(row.status))
            .map(row=>({
              id:`inventory-${row.id}`,inventoryEntryId:row.id,isInventory:true,
              ownerName:row.studentName,date:row.date,time:row.time,
              status:row.status,sessionNumber:row.sessionNumber,
              assignedCounselorId:user.id
            }))
        );


  const [todayKey, setTodayKey] = useState(() => manilaDateKey());
  useEffect(() => {
    const refresh = () => setTodayKey(manilaDateKey());
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);

  const appointments =
    useMemo(
      () =>
        [...rows]
          .filter(
            row =>
              row.date &&
              row.time
          )
          .sort(
            (a, b) => {

              const dateDifference =
                counselingAppointmentSortValue(
                  a
                ) -
                counselingAppointmentSortValue(
                  b
                );


              if (
                dateDifference !==
                0
              ) {

                return dateDifference;
              }


              return String(
                a.ownerName || ""
              ).localeCompare(
                String(
                  b.ownerName || ""
                )
              );
            }
          ),
      [rows]
    );


  function normalizedStatus(
    row
  ) {

    return normalizeCounselingRequestStatus(
      row?.status ||
      "For review"
    );
  }


  function isPendingAppointment(
    row
  ) {

    const status =
      normalizedStatus(
        row
      );


    return (
      status ===
        "Pending approval" ||
      status ===
        "For review"
    );
  }


  function isScheduledAppointment(
    row
  ) {

    return isConfirmedScheduleStatus(normalizedStatus(row));
  }


  function isTerminatedAppointment(
    row
  ) {

    return (
      normalizedStatus(
        row
      ) ===
      "Terminated"
    );
  }


  function isOperationalAppointment(
    row
  ) {

    return (
      isPendingAppointment(
        row
      ) ||
      isScheduledAppointment(
        row
      )
    );
  }


  function pendingTransferFor(
    row
  ) {

    return (
      pendingTransferByConsultation.get(
        row.id
      ) ||
      null
    );
  }


  function canTransferFromSchedule(
    row
  ) {

    if (
      isSuperAdmin ||
      user.role !==
        "counselor" ||
      pendingTransferFor(
        row
      )
    ) {

      return false;
    }


    return (
      row.assignedCounselorId ===
      user.id
    );
  }


  function isTransferRelatedAppointment(
    row
  ) {

    return Boolean(
      row.transferredFromCounselorId ||
      row.transferStatus ===
        "Approved"
    );
  }


  function isTodayAppointment(
    row
  ) {

    return (
      row.date ===
      todayKey
    );
  }


  function isTerminatedScheduleRecord(
    row
  ) {

    return isTerminatedAppointment(
      row
    );
  }


  const scheduleCounts =
    useMemo(
      () => ({
        today:
          appointments.filter(
            row =>
              isTodayAppointment(
                row
              ) &&
              isOperationalAppointment(
                row
              )
          ).length,

        pending:
          appointments.filter(
            row =>
              row.date >=
                todayKey &&
              isPendingAppointment(
                row
              )
          ).length,

        scheduled:
          appointments.filter(
            row =>
              row.date >=
                todayKey &&
              isScheduledAppointment(
                row
              )
          ).length,

        terminated:
          appointments.filter(
            isTerminatedScheduleRecord
          ).length,

        transfers:
          appointments.filter(
            isTransferRelatedAppointment
          ).length
      }),
      [
        appointments,
        todayKey
      ]
    );


  // Pending requests belong to Counseling Requests, not confirmed appointments.
  const scheduledAppointments = appointments.filter(row =>
    isScheduledAppointment(row) && !isTerminatedScheduleRecord(row)
  );
  const historyAppointments = appointments.filter(row =>
    isTerminatedScheduleRecord(row)
  );
  const { today: todayAppointments, upcoming: futureAppointments, active: activeAppointments, tomorrow: tomorrowAppointments, overdue: overdueAppointments } = scheduleDayBuckets(scheduledAppointments, todayKey);
  const upcomingAppointments = isSuperAdmin ? activeAppointments : futureAppointments;
  const activeDate = selectedScheduleDate || todayKey;
  const pastCalendarDate = !isSuperAdmin && activeDate < todayKey;
  const visibleAppointments = scheduleView === "history"
    ? historyAppointments
    : scheduleView === "overdue"
      ? overdueAppointments
      : (isSuperAdmin ? scheduledAppointments : activeAppointments).filter(row => row.date === activeDate);
  const calendarAnchor = new Date(`${todayKey}T12:00:00`);
  const calendarMonth = new Date(calendarAnchor.getFullYear(), calendarAnchor.getMonth() + calendarMonthOffset, 1);
  const calendarYear = calendarMonth.getFullYear();
  const calendarMonthNumber = calendarMonth.getMonth();
  const calendarStartOffset = calendarMonth.getDay();
  const calendarDays = new Date(calendarYear, calendarMonthNumber + 1, 0).getDate();
  const calendarDateKey = day => `${calendarYear}-${String(calendarMonthNumber + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const calendarCounts = new Map();
  activeAppointments.forEach(row => calendarCounts.set(row.date, (calendarCounts.get(row.date) || 0) + 1));
  const overdueCounts = new Map();
  overdueAppointments.forEach(row => overdueCounts.set(row.date, (overdueCounts.get(row.date) || 0) + 1));
  const displayDate = date => new Date(`${date}T12:00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  const groupedAppointments =
    useMemo(
      () => {

        const groups =
          new Map();


        visibleAppointments.forEach(
          row => {

            const key =
              row.date;


            if (
              !groups.has(
                key
              )
            ) {

              groups.set(
                key,
                []
              );
            }


            groups
              .get(
                key
              )
              .push(
                row
              );
          }
        );


        return Array.from(
          groups.entries()
        ).map(
          ([date, items]) => ({
            date,
            items
          })
        );
      },
      [
        visibleAppointments
      ]
    );


  const duplicateOperationalSlots =
    useMemo(
      () => {

        const counts =
          new Map();


        appointments
          .filter(
            row =>
              row.date >=
                todayKey &&
              isOperationalAppointment(
                row
              )
          )
          .forEach(
            row => {

              const key =
                `${row.date}|${row.time}`;


              counts.set(
                key,
                (
                  counts.get(
                    key
                  ) ||
                  0
                ) + 1
              );
            }
          );


        return new Set(
          Array.from(
            counts.entries()
          )
            .filter(
              ([, count]) =>
                count > 1
            )
            .map(
              ([key]) =>
                key
            )
        );
      },
      [
        appointments,
        todayKey
      ]
    );


  function formatScheduleDate(
    dateText
  ) {

    const parsed =
      new Date(
        `${dateText}T00:00:00`
      );


    if (
      Number.isNaN(
        parsed.getTime()
      )
    ) {

      return dateText;
    }


    return parsed
      .toLocaleDateString(
        "en-PH",
        {
          weekday:
            "long",

          month:
            "long",

          day:
            "numeric",

          year:
            "numeric"
        }
      )
      .toUpperCase();
  }


  function statusAppearance(
    status
  ) {

    if (
      counselingRequestIsScheduled(
        status
      )
    ) {

      return {
        background:
          "#e8f7ee",

        color:
          "#166534",

        border:
          "1px solid #bbf7d0"
      };
    }


    if (
      status ===
      "Pending approval" ||
      status ===
      "For review"
    ) {

      return {
        background:
          "#fff7e6",

        color:
          "#92400e",

        border:
          "1px solid #fde68a"
      };
    }


    if (
      status ===
      "Follow up Counseling is recommended"
    ) {

      return {
        background:
          "#fff1f2",

        color:
          "#9f1239",

        border:
          "1px solid #fecdd3"
      };
    }


    if (
      status ===
      "For referral"
    ) {

      return {
        background:
          "#f3e8ff",

        color:
          "#6b21a8",

        border:
          "1px solid #e9d5ff"
      };
    }


    if (
      status ===
      "Counseling is optional"
    ) {

      return {
        background:
          "#eef2ff",

        color:
          "#3730a3",

        border:
          "1px solid #c7d2fe"
      };
    }


    if (
      status ===
      "Terminated"
    ) {

      return {
        background:
          "#f1f5f9",

        color:
          "#475569",

        border:
          "1px solid #cbd5e1"
      };
    }


    return {
      background:
        "#eef2ff",

      color:
        "#1e3a8a",

      border:
        "1px solid #c7d2fe"
    };
  }


  function openAppointment(
    appointment
  ) {

    if (appointment.isInventory) {
      navigate("/individual-inventory", {state:{inventoryEntryId:appointment.inventoryEntryId}});
      return;
    }
    navigate(
      "/counseling-requests",
      {
        state: {
          requestId:
            appointment.id,

          fromSchedule:
            true,

          requestNavigationKey:
            `${appointment.id}-schedule`
        }
      }
    );
  }


  const scheduleLoading =
    rowsAreLoading(
      departmentRows,
      ...(
        isSuperAdmin
          ? []
          : [
              transferredAssignedRows,
              inventoryAppointments,
              pendingTransferRows,
              outgoingTransferRows
            ]
      )
    );


  const scheduleError =
    firstRowsError(
      departmentRows,
      ...(
        isSuperAdmin
          ? []
          : [
              transferredAssignedRows,
              inventoryAppointments,
              pendingTransferRows,
              outgoingTransferRows
            ]
      )
    );


  if (
    scheduleLoading
  ) {

    return (
      <>
        <PageTitle
          title="Counselor Schedule"
          subtitle="Counseling activity is grouped by date and time."
        />

        <section className="panel">
          <Empty
            text="Loading counselor schedule..."
          />
        </section>
      </>
    );
  }


  if (
    scheduleError
  ) {

    return (
      <>
        <PageTitle
          title="Counselor Schedule"
          subtitle="Counseling activity is grouped by date and time."
        />

        <div className="error-box">
          {scheduleError}
        </div>
      </>
    );
  }


  return (
    <>
      <PageTitle title="My Counseling Schedule" subtitle="See today's appointments at a glance, or select a date on the calendar." />
      <section className="panel" style={{ maxWidth: 1180, margin: "0 auto" }}>
        <div className="mindtrack-schedule-stats">
          <div className="mindtrack-schedule-stat"><span>Today</span><strong>{todayAppointments.length}</strong></div>
          <div className="mindtrack-schedule-stat"><span>Upcoming</span><strong>{upcomingAppointments.length}</strong></div>
          <div className="mindtrack-schedule-stat"><span>Session history</span><strong>{historyAppointments.length}</strong></div>
        </div>
        <div className="mindtrack-schedule-tabs" role="group" aria-label="Schedule views">
          <button type="button" className={scheduleView === "schedule" ? "active" : ""} onClick={() => setScheduleView("schedule")}>My Schedule</button>
          {!isSuperAdmin && <button type="button" className={scheduleView === "overdue" ? "active" : ""} onClick={() => setScheduleView("overdue")}>Needs review ({overdueAppointments.length})</button>}
          <button type="button" className={scheduleView === "history" ? "active" : ""} onClick={() => setScheduleView("history")}>Session History</button>
        </div>
        {scheduleView === "schedule" && (
          <>
            <div className="mindtrack-schedule-section-heading">
              <div><h3>Today's Schedule</h3><p>{displayDate(todayKey)}</p></div>
              <span>{todayAppointments.length} {todayAppointments.length === 1 ? "session" : "sessions"}</span>
            </div>
            {todayAppointments.length === 0 ? (
              <div className="mindtrack-schedule-empty">No confirmed counseling sessions today.</div>
            ) : (
              <div className="mindtrack-today-list">
                {todayAppointments.map(row => (
                  <button key={row.id} type="button" onClick={() => openAppointment(row)}>
                    <strong>{row.time}</strong><span>{row.ownerName || "Student"}</span>
                    <small>{normalizedStatus(row)}{row.sessionNumber ? ` · Session ${row.sessionNumber}` : ""}</small>
                    <span className="mindtrack-schedule-open">View session</span>
                  </button>
                ))}
              </div>
            )}
            {!isSuperAdmin && (tomorrowAppointments.length > 0 || overdueAppointments.length > 0) && <section className="mt-schedule-reminders" aria-label="Counseling schedule reminders">
              {tomorrowAppointments.length > 0 && <div className="mt-reminder-card" role="status"><h3>Tomorrow’s sessions · {nextDateKey(todayKey)}</h3><p>Reminder: prepare for {tomorrowAppointments.length} confirmed session(s) tomorrow.</p>{tomorrowAppointments.map(row => <button key={row.id} type="button" className="secondary-button" onClick={() => openAppointment(row)}>{row.time} · {row.ownerName || "Student"}</button>)}</div>}
              {overdueAppointments.length > 0 && <div className="mt-reminder-card mt-reminder-overdue"><h3>Past sessions requiring review · {overdueAppointments.length}</h3><p>These appointments are past their date and still have a confirmed status. Review their actual outcome or reschedule. No records are deleted or marked completed automatically.</p><button type="button" className="secondary-button" onClick={() => setScheduleView("overdue")}>Review past sessions</button></div>}
            </section>}
            <div className="mindtrack-calendar-shell">
              <div className="mindtrack-calendar-heading">
                <div>
                  <span className="mindtrack-calendar-eyebrow">Monthly Calendar</span>
                  <h3>{calendarMonth.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</h3>
                  <p>Choose an available date to view confirmed counseling sessions.</p>
                </div>
                <div className="mindtrack-calendar-controls" aria-label="Calendar month controls">
                  <button type="button" aria-label="Previous month" onClick={() => setCalendarMonthOffset(n => n - 1)}>‹</button>
                  <button type="button" className="mindtrack-calendar-today-button" onClick={() => { setCalendarMonthOffset(0); setSelectedScheduleDate(null); }}>Today</button>
                  <button type="button" aria-label="Next month" onClick={() => setCalendarMonthOffset(n => n + 1)}>›</button>
                </div>
              </div>

              <div id="mindtrack-monthly-calendar" className="mindtrack-calendar-board">
                <div className="mindtrack-calendar-grid" role="group" aria-label="Choose appointment date">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => <div key={day} className="mindtrack-calendar-weekday">{day}</div>)}
                  {Array.from({ length: calendarStartOffset }, (_, i) => <div key={`blank-${i}`} className="mindtrack-calendar-blank" aria-hidden="true" />)}
                  {Array.from({ length: calendarDays }, (_, i) => {
                    const day = i + 1;
                    const date = calendarDateKey(day);
                    const count = calendarCounts.get(date) || 0;
                    const reviewCount = isSuperAdmin ? 0 : overdueCounts.get(date) || 0;
                    const holiday = counselingHolidayName(date);
                    const weekend = isWeekendCounselingDate(date);
                    const disabled = weekend || Boolean(holiday);
                    const unavailableReason = holiday || (weekend ? "Weekend" : "");
                    return <button key={date} type="button" disabled={disabled} title={unavailableReason || displayDate(date)} className={`mindtrack-calendar-day ${date === activeDate && !disabled ? "selected" : ""} ${date === todayKey ? "today" : ""} ${disabled ? "unavailable" : ""}`} aria-label={`${displayDate(date)}${unavailableReason ? `, ${unavailableReason}, unavailable` : ""}, ${count} scheduled sessions${reviewCount ? `, ${reviewCount} need review` : ""}`} aria-pressed={!disabled && date === activeDate} onClick={() => { if (!disabled) setSelectedScheduleDate(date); }}>
                      <span className="mindtrack-calendar-date-number">{day}</span>
                      <span className="mindtrack-calendar-day-content">
                        {holiday && <span className="mindtrack-calendar-holiday-name" title={holiday}>{holiday}</span>}
                        {!holiday && weekend && <span className="mindtrack-calendar-unavailable-label">Weekend</span>}
                        {!disabled && count === 0 && <span className="mindtrack-calendar-available-label">{date < todayKey ? "Past date" : "Available"}</span>}
                        {count > 0 && <small>{count} {count === 1 ? "session" : "sessions"}</small>}
                        {reviewCount > 0 && <span className="mt33-calendar-review">{reviewCount} to review</span>}
                      </span>
                    </button>;
                  })}
                </div>
                <div className="mindtrack-calendar-legend" aria-label="Calendar legend">
                  <span><i className="today-dot" /> Today</span>
                  <span><i className="session-dot" /> Has session</span>
                  <span><i className="unavailable-dot" /> Weekend / holiday</span>
                  {!isSuperAdmin && <span>“To review” = past unresolved appointment</span>}
                </div>
              </div>
            </div>
            <div className="mindtrack-schedule-section-heading">
              <div><h3>Appointments for {displayDate(activeDate)}</h3><p>{activeDate < todayKey ? (isSuperAdmin ? "Past scheduled records — review their actual status." : "Past date — review unresolved appointments separately.") : "Select a calendar date to see its confirmed sessions."}</p></div>
              <span>{visibleAppointments.length} {visibleAppointments.length === 1 ? "session" : "sessions"}</span>
            </div>
          </>
        )}
        {scheduleView === "schedule" && pastCalendarDate && (overdueCounts.get(activeDate) || 0) > 0 && (
          <div className="mt-reminder-card mt-reminder-overdue"><p>{overdueCounts.get(activeDate)} past appointment(s) on this date need review.</p><button type="button" className="secondary-button" onClick={() => setScheduleView("overdue")}>Open needs review</button></div>
        )}
        {scheduleView === "overdue" && (
          <div className="mindtrack-schedule-section-heading"><div><h3>Past sessions requiring review</h3><p>Open each appointment to update its actual outcome or reschedule. Existing records are preserved.</p></div><span>{overdueAppointments.length} to review</span></div>
        )}
        {scheduleView === "history" && (
          <div className="mindtrack-schedule-section-heading"><div><h3>Session History</h3><p>Previously terminated counseling sessions.</p></div><span>{historyAppointments.length} records</span></div>
        )}
        {
          scheduleView === "schedule" && duplicateOperationalSlots.size >
          0
        && (

          <div
            className="notice"
            style={{
              marginBottom:
                "18px"
            }}
          >

            <strong>
              Schedule check:
            </strong>
            {" "}
            MindTrack detected
            {" "}
            {
              duplicateOperationalSlots.size
            }
            {" "}
            active date/time
            {
              duplicateOperationalSlots.size ===
              1
                ? " slot"
                : " slots"
            }
            {" "}
            with more than one pending or scheduled request.
            Review the highlighted appointments to make sure there is no counselor conflict.

          </div>

        )}


        {
          visibleAppointments.length === 0
            ? <Empty text={scheduleView === "history" ? "No terminated counseling sessions." : scheduleView === "overdue" ? "No past appointments need review." : pastCalendarDate ? "This date has passed. Past sessions are not counted as upcoming." : "No confirmed sessions for this date."} />
            : groupedAppointments.map(
                group => (

                  <section
                    key={
                      group.date
                    }
                    style={{
                      marginBottom:
                        "24px"
                    }}
                  >

                    <div
                      style={{
                        display:
                          "flex",

                        alignItems:
                          "center",

                        gap:
                          "12px",

                        marginBottom:
                          "12px"
                      }}
                    >

                      <strong
                        style={{
                          fontSize:
                            "0.9rem",

                          letterSpacing:
                            "0.035em",

                          color:
                            "#334155",

                          whiteSpace:
                            "nowrap"
                        }}
                      >
                        {
                          formatScheduleDate(
                            group.date
                          )
                        }
                      </strong>


                      <div
                        style={{
                          height:
                            "1px",

                          background:
                            "#dbe3ef",

                          flex:
                            1
                        }}
                      />

                    </div>


                    <div
                      style={{
                        display:
                          "grid",

                        gridTemplateColumns:
                          "repeat(2, minmax(0, 1fr))",

                        gap:
                          "12px"
                      }}
                      className="schedule-organized-grid"
                    >

                      {group.items.map(
                        row => {

                          const status =
                            normalizedStatus(
                              row
                            );


                          const appearance =
                            statusAppearance(
                              status
                            );


                          const slotKey =
                            `${row.date}|${row.time}`;


                          const hasPossibleConflict =
                            duplicateOperationalSlots.has(
                              slotKey
                            ) &&
                            isOperationalAppointment(
                              row
                            );


                          const pendingTransfer =
                            pendingTransferFor(
                              row
                            );


                          const transferredToCurrentCounselor =
                            Boolean(
                              row.transferredFromCounselorId &&
                              row.assignedCounselorId ===
                                user.id
                            );


                          return (

                            <button
                              type="button"
                              className="schedule-card-button"
                              key={
                                row.id
                              }
                              onClick={
                                () =>
                                  openAppointment(
                                    row
                                  )
                              }
                              title="Open counseling request"
                              style={{
                                width:
                                  "100%",

                                minHeight:
                                  "150px",

                                display:
                                  "grid",

                                gridTemplateColumns:
                                  "44px minmax(0, 1fr)",

                                gap:
                                  "12px",

                                textAlign:
                                  "left",

                                border:
                                  hasPossibleConflict
                                    ? "1px solid #f59e0b"
                                    : "1px solid #d7e0ee",

                                borderRadius:
                                  "14px",

                                background:
                                  "#ffffff",

                                padding:
                                  "16px",

                                cursor:
                                  "pointer",

                                boxShadow:
                                  "0 1px 2px rgba(15, 23, 42, 0.03)"
                              }}
                            >

                              <div className="mt23-schedule-icon"
                                style={{
                                  width:
                                    "40px",

                                  height:
                                    "40px",

                                  borderRadius:
                                    "12px",

                                  background:
                                    "#eef4ff",

                                  display:
                                    "grid",

                                  placeItems:
                                    "center",

                                  color:
                                    "#1d4ed8"
                                }}
                              >
                                <Calendar
                                  size={
                                    20
                                  }
                                />
                              </div>


                              <div
                                style={{
                                  minWidth:
                                    0,

                                  display:
                                    "flex",

                                  flexDirection:
                                    "column",

                                  height:
                                    "100%"
                                }}
                              >

                                <div
                                  style={{
                                    display:
                                      "flex",

                                    justifyContent:
                                      "space-between",

                                    gap:
                                      "12px",

                                    alignItems:
                                      "flex-start"
                                  }}
                                >

                                  <strong
                                    style={{
                                      fontSize:
                                        "1rem",

                                      color:
                                        "#0f172a"
                                    }}
                                  >
                                    {
                                      row.time
                                    }
                                  </strong>


                                  {hasPossibleConflict && (

                                    <span className="mt23-schedule-warning"
                                      style={{
                                        fontSize:
                                          "0.72rem",

                                        fontWeight:
                                          800,

                                        color:
                                          "#92400e",

                                        background:
                                          "#fff7e6",

                                        border:
                                          "1px solid #fde68a",

                                        padding:
                                          "4px 7px",

                                        borderRadius:
                                          "999px",

                                        whiteSpace:
                                          "nowrap"
                                      }}
                                    >
                                      Check conflict
                                    </span>

                                  )}

                                </div>


                                <div
                                  style={{
                                    marginTop:
                                      "8px",

                                    fontWeight:
                                      700,

                                    color:
                                      "#1e293b"
                                  }}
                                >
                                  {
                                    row.ownerName ||
                                    "User"
                                  }
                                </div>


                                {Number(
                                  row.sessionNumber ||
                                  0
                                ) > 0 && (

                                  <div
                                    style={{
                                      marginTop:
                                        "3px",

                                      color:
                                        "#173f8f",

                                      fontSize:
                                        "0.78rem",

                                      fontWeight:
                                        800
                                    }}
                                  >
                                    Session
                                    {" "}
                                    {
                                      row.sessionNumber
                                    }
                                  </div>

                                )}


                                <div
                                  style={{
                                    marginTop:
                                      "3px",

                                    color:
                                      "#64748b",

                                    lineHeight:
                                      1.4
                                  }}
                                >

                                  {
                                    row.program ||
                                    row.department ||
                                    "Program not specified"
                                  }

                                  {row.mode && (
                                    <>
                                      {" · "}
                                      {row.mode}
                                    </>
                                  )}

                                </div>


                                {
                                  (
                                    pendingTransfer ||
                                    transferredToCurrentCounselor
                                  ) && (

                                    <div
                                      style={{
                                        display:
                                          "flex",

                                        flexWrap:
                                          "wrap",

                                        gap:
                                          "6px",

                                        marginTop:
                                          "10px"
                                      }}
                                    >

                                      {pendingTransfer && (

                                        <span className="mt23-schedule-warning"
                                          style={{
                                            background:
                                              "#fff7e6",

                                            color:
                                              "#92400e",

                                            border:
                                              "1px solid #fde68a",

                                            borderRadius:
                                              "999px",

                                            padding:
                                              "4px 8px",

                                            fontSize:
                                              "0.72rem",

                                            fontWeight:
                                              800
                                          }}
                                        >
                                          Transfer awaiting approval
                                        </span>

                                      )}


                                      {transferredToCurrentCounselor && (

                                        <span className="mt23-schedule-success"
                                          style={{
                                            background:
                                              "#ecfdf5",

                                            color:
                                              "#166534",

                                            border:
                                              "1px solid #bbf7d0",

                                            borderRadius:
                                              "999px",

                                            padding:
                                              "4px 8px",

                                            fontSize:
                                              "0.72rem",

                                            fontWeight:
                                              800
                                          }}
                                        >
                                          Transferred to you
                                        </span>

                                      )}

                                    </div>

                                  )
                                }


                                <div
                                  style={{
                                    display:
                                      "flex",

                                    justifyContent:
                                      "space-between",

                                    alignItems:
                                      "center",

                                    gap:
                                      "10px",

                                    flexWrap:
                                      "wrap",

                                    marginTop:
                                      "auto",

                                    paddingTop:
                                      "14px"
                                  }}
                                >

                                  <span className="mt23-schedule-status" data-status={status}
                                    style={{
                                      ...appearance,

                                      display:
                                        "inline-flex",

                                      alignItems:
                                        "center",

                                      borderRadius:
                                        "999px",

                                      padding:
                                        "5px 9px",

                                      fontSize:
                                        "0.75rem",

                                      fontWeight:
                                        700
                                    }}
                                  >
                                    {status}
                                  </span>
                                  {scheduleView === "overdue" && <span className="mt33-calendar-review">Needs review</span>}


                                  <span
                                    style={{
                                      fontSize:
                                        "0.8rem",

                                      fontWeight:
                                        800,

                                      color:
                                        "#1d4ed8"
                                    }}
                                  >
                                    {
                                      pendingTransfer
                                        ? "View transfer"
                                        : "Open request"
                                    }
                                  </span>

                                </div>

                              </div>

                            </button>

                          );
                        }
                      )}

                    </div>

                  </section>

                )
              )
        }

      </section>


      <style>
        {`
          @media (max-width: 900px) {
            .schedule-summary-grid {
              grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            }

            .schedule-organized-grid {
              grid-template-columns: minmax(0, 1fr) !important;
            }
          }

          @media (max-width: 560px) {
            .schedule-summary-grid {
              grid-template-columns: minmax(0, 1fr) !important;
            }
          }
        `}
      </style>

    </>

  );
}

// ======================================================
// ACCOUNT MANAGEMENT
// ======================================================

function Accounts() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isSuperAdmin = user?.role === "super_admin";
  const [locallyApprovedIds, setLocallyApprovedIds] = useState([]);
  const [approvingAccountId, setApprovingAccountId] = useState("");
  const [rejectingAccountId, setRejectingAccountId] = useState("");
  const [approvalMessage, setApprovalMessage] = useState("");
  const [approvalError, setApprovalError] = useState("");

  const [locallyRejectedAccounts, setLocallyRejectedAccounts] = useState([]);
  const accountApprovalStatus = account =>
    locallyRejectedAccounts.includes(String(account?.id || "")) ? "Rejected" :
    locallyApprovedIds.includes(String(account?.id || "")) ? "Approved" : account?.approvalStatus || "Unknown";
  async function approveAccount(account) {
    if (!isSuperAdmin || !account?.id || approvingAccountId || rejectingAccountId || accountApprovalStatus(account) !== "Pending approval" || account.emailVerified !== true) return;
    if (!window.confirm(`Approve ${account.name || "this account"} as ${accountRoleFilterLabel(account.role)}?`)) return;
    setApprovingAccountId(account.id);
    setApprovalMessage("");setApprovalError("");
    try {
      const result = await approveMindTrackAccount(account.id);
      if (!result) return;
      setLocallyApprovedIds(current => [...new Set([...current, String(account.id)])]);
      setApprovalMessage(`${account.name || "Account"} approved. Counselors are now activated in the counselor directory. ${result.notificationStatus === "queued" ? "Automatic approval email queued for delivery." : result.notificationStatus === "already-queued" ? "Approval email already recorded." : "No approval email was queued."}`);
    } catch (error) {
      setApprovalError(error?.message || "Could not approve the account.");
      window.dispatchEvent(new Event("mindtrack:profiles-changed"));
    } finally { setApprovingAccountId(""); }
  }

  async function rejectAccount(account) {
    if (!isSuperAdmin || !account?.id || approvingAccountId || rejectingAccountId) return;
    if (accountApprovalStatus(account) !== "Pending approval") return;
    if (!window.confirm(`Reject registration for ${account.name || "this account"}? The account will be removed from both admin lists, and an automatic email will ask the user to register again. The audit record is retained.`)) return;
    setRejectingAccountId(account.id);
    setApprovalMessage(""); setApprovalError("");
    try {
      const result = await rejectMindTrackAccount(account.id);
      setLocallyRejectedAccounts(current => [...new Set([...current, String(account.id)])]);
      setApprovalMessage(`${account.name || "Account"} rejected and removed from both admin lists. ${result.notificationStatus === "queued" ? "Automatic rejection email queued for delivery." : "No eligible institutional email; notification not queued."} The user may register again.`);
    } catch (error) {
      setApprovalError(error?.message || "Could not reject the account.");
      window.dispatchEvent(new Event("mindtrack:profiles-changed"));
    }
    finally { setRejectingAccountId(""); }
  }

  const users =
    useRows(
      "users", { autoRefresh: isSuperAdmin }
    );


  const [
    selectedRoleFilter,
    setSelectedRoleFilter
  ] = useState(
    "All Roles"
  );


  const [
    selectedCollegeFilter,
    setSelectedCollegeFilter
  ] = useState(
    "All colleges / offices"
  );


  const [
    selectedProgramFilter,
    setSelectedProgramFilter
  ] = useState(
    "All programs"
  );


  function accountRoleFilterLabel(
    role
  ) {

    const normalizedRole =
      String(
        role ||
        ""
      )
        .trim()
        .toLowerCase();


    if (
      normalizedRole ===
      "student"
    ) {

      return "Student";
    }


    if (
      normalizedRole ===
        "teaching" ||
      normalizedRole ===
        "faculty"
    ) {

      return "Teaching";
    }


    if (
      normalizedRole ===
        "non_teaching" ||
      normalizedRole ===
        "non-teaching" ||
      normalizedRole ===
        "personnel"
    ) {

      return "Non-teaching";
    }


    if (
      normalizedRole ===
      "counselor"
    ) {

      return "Counselor";
    }


    if (
      normalizedRole ===
      "super_admin"
    ) {

      return "Super Admin";
    }


    return systemRoleLabel(
      role
    );
  }


  const accountCollegeOptions =
    Array.from(
      new Set(
        users
          .map(
            account =>
              String(
                account.department ||
                ""
              ).trim()
          )
          .filter(Boolean)
      )
    ).sort(
      (a, b) =>
        a.localeCompare(b)
    );


  const accountProgramOptions =
    Array.from(
      new Set(
        users
          .filter(
            account =>
              selectedCollegeFilter ===
                "All colleges / offices" ||
              String(
                account.department ||
                ""
              ).trim() ===
                selectedCollegeFilter
          )
          .map(
            account =>
              String(
                account.program ||
                ""
              ).trim()
          )
          .filter(Boolean)
      )
    ).sort(
      (a, b) =>
        a.localeCompare(b)
    );


  const visibleAccounts =
    users
      .filter(
        account => {

          const matchesRole =
            selectedRoleFilter ===
              "All Roles" ||
            accountRoleFilterLabel(
              account.role
            ) ===
              selectedRoleFilter;


          const matchesCollege =
            selectedCollegeFilter ===
              "All colleges / offices" ||
            String(
              account.department ||
              ""
            ).trim() ===
              selectedCollegeFilter;


          const matchesProgram =
            selectedProgramFilter ===
              "All programs" ||
            String(
              account.program ||
              ""
            ).trim() ===
              selectedProgramFilter;


          return (
            matchesRole &&
            matchesCollege &&
            matchesProgram &&
            accountApprovalStatus(account) !== "Rejected"
          );
        }
      )
      .sort(
        (a, b) =>
          String(
            a.name ||
            ""
          ).localeCompare(
            String(
              b.name ||
              ""
            )
          )
      );


  if (users.loading) {

    return (
      <>
        <PageTitle
          title="Account Management"
          subtitle="Super Admin overview of Student, Teaching, Non-teaching, Counselor, and Super Admin accounts."
        />

        <section className="panel">
          <Empty
            text="Loading accounts..."
          />
        </section>
      </>
    );
  }


  if (users.error) {

    return (
      <>
        <PageTitle
          title="Account Management"
          subtitle="Super Admin overview of Student, Teaching, Non-teaching, Counselor, and Super Admin accounts."
        />

        <div className="error-box">
          {users.error}
        </div>
      </>
    );
  }


  return (

    <>

      <PageTitle

        title="Account Management"

        subtitle="Super Admin overview of Student, Teaching, Non-teaching, Counselor, and Super Admin accounts."

      />


      <section className="panel account-management-filter-panel">

        <div className="profile-filter-heading">

          <div>

            <h2>
              Filter Accounts
            </h2>

            <p>
              Filter the account list by role, college / office, and program.
            </p>

          </div>


          <span className="profile-result-count">
            {visibleAccounts.length} result{visibleAccounts.length === 1 ? "" : "s"}
          </span>

        </div>


        <AccountAutoRefreshLabelV27 />
        <div className="account-role-filter-row account-management-filter-grid">

          <label>
            Role

            <select
              value={selectedRoleFilter}
              onChange={
                event =>
                  setSelectedRoleFilter(
                    event.target.value
                  )
              }
            >
              <option>All Roles</option>
              <option>Student</option>
              <option>Teaching</option>
              <option>Non-teaching</option>
              <option>Counselor</option>
            </select>
          </label>


          <label>
            College / Office

            <select
              value={selectedCollegeFilter}
              onChange={
                event => {
                  setSelectedCollegeFilter(
                    event.target.value
                  );
                  setSelectedProgramFilter(
                    "All programs"
                  );
                }
              }
            >
              <option>
                All colleges / offices
              </option>

              {accountCollegeOptions.map(
                college => (
                  <option
                    key={college}
                    value={college}
                  >
                    {college}
                  </option>
                )
              )}
            </select>
          </label>


          <label>
            Program

            <select
              value={selectedProgramFilter}
              onChange={
                event =>
                  setSelectedProgramFilter(
                    event.target.value
                  )
              }
            >
              <option>
                All programs
              </option>

              {accountProgramOptions.map(
                program => (
                  <option
                    key={program}
                    value={program}
                  >
                    {program}
                  </option>
                )
              )}
            </select>
          </label>

        </div>

      </section>


      <AccountIntegrityNoticeV24 issues={users.accountIssues} />
      {approvalMessage && <div className="success-box profile-approval-notice">{approvalMessage}</div>}
      {approvalError && <div className="error-box profile-approval-notice">{approvalError}</div>}

      <section className="panel">


        <div className="user-list-heading"><div><h2>Account List</h2><p>Review account status and manage pending registrations.</p></div></div>
        {visibleAccounts.length === 0 ? <Empty text="No accounts match the selected filters." /> : (
          <ul className="mt27-account-list" aria-label="Accounts">
            {visibleAccounts.map(account => (
              <li className="mt27-account-row" key={account.id}>
                <AccountListIdentityV27 account={account} roleLabel={systemRoleLabel(account.role)} status={accountApprovalStatus(account)} showEmail program={account.program || "—"} />
                <div className="mt27-account-actions">
                  {generalUserRole(String(account.role || "").trim().toLowerCase()) && (
                    <button type="button" className="mt27-view-profile" onClick={() => navigate(screenRouteWithParams({ pathname: "/user-profiles" }, { profile: account.id }))}><AccountViewIconV27 /> View Profile</button>
                  )}
                  {isSuperAdmin && accountApprovalStatus(account) === "Pending approval" && (
                    <div className="mt27-account-action-pair">
                      <button type="button" className="text-button admin-user-profile-approve-action" aria-label="Approve Account" disabled={Boolean(approvingAccountId || rejectingAccountId) || account.emailVerified !== true} title={account.emailVerified !== true ? "The applicant must verify their institutional email first." : "Approve this account"} onClick={() => void approveAccount(account)}>{approvingAccountId === account.id ? "Approving…" : "Approve"}</button>
                      <button type="button" className="text-button admin-user-profile-reject-action" aria-label="Reject Account" disabled={Boolean(approvingAccountId || rejectingAccountId)} onClick={() => void rejectAccount(account)}>{rejectingAccountId === account.id ? "Rejecting…" : "Reject"}</button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}


        <div className="notice">

          Counselor accounts may self-register but require email verification and Super Admin approval. Super Admin accounts are created only through the secure MySQL bootstrap script.

        </div>

      </section>

    </>

  );
}



// ======================================================
// FEEDBACK ANALYTICS - SUPER ADMIN
// ======================================================

function FeedbackAnalytics() {

  const [feedbackRows, setFeedbackRows] =
    useState([]);

  const [loadingFeedback, setLoadingFeedback] =
    useState(true);

  const [feedbackError, setFeedbackError] =
    useState("");


  useEffect(() => {
    let active = true;
    let requestVersion = 0;

    async function loadAnalytics() {
      const version = ++requestVersion;
      try {
        const records = await listAdminMindTrackFeedback();
        if (!active || version !== requestVersion) return;
        setFeedbackRows(records);
        setFeedbackError("");
      } catch (err) {
        if (!active || version !== requestVersion) return;
        console.error("Unable to load Firebase feedback analytics:", err);
        setFeedbackRows([]);
        setFeedbackError(err?.message || "Unable to load feedback summary.");
      } finally {
        if (active && version === requestVersion) setLoadingFeedback(false);
      }
    }

    void loadAnalytics();
    window.addEventListener("focus", loadAnalytics);
    window.addEventListener("mindtrack:feedback-changed", loadAnalytics);
    return () => {
      active = false;
      requestVersion += 1;
      window.removeEventListener("focus", loadAnalytics);
      window.removeEventListener("mindtrack:feedback-changed", loadAnalytics);
    };
  }, []);

  const total =
    feedbackRows.length;


  const average =
    total
      ? (
          feedbackRows.reduce(
            (sum, item) =>
              sum +
              Number(
                item.rating || 0
              ),
            0
          ) /
          total
        ).toFixed(2)

      : "0.00";


  const distribution =
    [5, 4, 3, 2, 1].map(
      stars => ({
        stars,
        count:
          feedbackRows.filter(
            item =>
              Number(
                item.rating
              ) === stars
          ).length
      })
    );


  const categoryCounts =
    Array.from(
      new Set(
        feedbackRows.map(
          item =>
            item.category ||
            "Overall Experience"
        )
      )
    )
      .map(
        category => ({
          category,
          count:
            feedbackRows.filter(
              item =>
                (
                  item.category ||
                  "Overall Experience"
                ) === category
            ).length
        })
      )
      .sort(
        (a, b) =>
          b.count - a.count
      );


  return (

    <section className="panel feedback-analytics-panel">

      <div className="feedback-section-heading">

        <div>

          <h2>
            System Ratings & Feedback
          </h2>

          <p>
            Summary of feedback submitted by Student, Teaching, and Non-teaching users.
          </p>

        </div>

      </div>


      {loadingFeedback

        ? (

          <Empty
            text="Loading ratings and feedback..."
          />

        )

        : feedbackError

          ? (

            <div className="error-box">
              {feedbackError}
            </div>

          )

          : (

            <>

              <div className="feedback-summary-grid">

                <div className="feedback-summary-card">

                  <Star
                    size={28}
                    fill="currentColor"
                  />

                  <span>
                    Average Rating
                  </span>

                  <strong>
                    {average} / 5
                  </strong>

                </div>


                <div className="feedback-summary-card">

                  <ClipboardList
                    size={28}
                  />

                  <span>
                    Total Feedback
                  </span>

                  <strong>
                    {total}
                  </strong>

                </div>

              </div>


              <div className="feedback-report-grid">

                <div className="feedback-report-block">

                  <h3>
                    Rating Distribution
                  </h3>


                  {distribution.map(
                    item => (

                      <div
                        className="feedback-distribution-row"
                        key={item.stars}
                      >

                        <span>
                          {
                            "★".repeat(
                              item.stars
                            )
                          }
                        </span>


                        <div className="feedback-distribution-bar">

                          <i
                            style={{
                              width:
                                `${
                                  total
                                    ? (
                                        item.count /
                                        total
                                      ) * 100
                                    : 0
                                }%`
                            }}
                          />

                        </div>


                        <b>
                          {item.count}
                        </b>

                      </div>

                    )
                  )}

                </div>


                <div className="feedback-report-block">

                  <h3>
                    Feedback Categories
                  </h3>


                  {categoryCounts.length === 0

                    ? (
                      <p className="feedback-help-text">
                        No category data yet.
                      </p>
                    )

                    : categoryCounts.map(
                        item => (

                          <div
                            className="feedback-category-row"
                            key={item.category}
                          >

                            <span>
                              {item.category}
                            </span>

                            <strong>
                              {item.count}
                            </strong>

                          </div>

                        )
                      )
                  }

                </div>

              </div>


              <div className="feedback-recent-section">

                <h3>
                  Recent User Feedback
                </h3>


                {feedbackRows.length === 0

                  ? (

                    <Empty
                      text="No ratings or feedback have been submitted yet."
                    />

                  )

                  : (

                    <div className="table-wrap">

                      <table>

                        <thead>

                          <tr>

                            <th>
                              Name
                            </th>

                            <th>
                              Role
                            </th>

                            <th>
                              Department
                            </th>

                            <th>
                              Rating
                            </th>

                            <th>
                              Category
                            </th>

                            <th>
                              Feedback
                            </th>

                            <th>
                              Date
                            </th>

                          </tr>

                        </thead>


                        <tbody>

                          {feedbackRows
                            .slice(
                              0,
                              20
                            )
                            .map(
                              item => (

                                <tr
                                  key={item.id}
                                >

                                  <td>
                                    {
                                      item.ownerName ||
                                      "User"
                                    }
                                  </td>

                                  <td>
                                    {
                                      systemRoleLabel(
                                        item.role
                                      )
                                    }
                                  </td>

                                  <td>
                                    {
                                      item.department ||
                                      "—"
                                    }
                                  </td>

                                  <td>
                                    <span className="table-star-rating">
                                      {
                                        "★".repeat(
                                          Number(
                                            item.rating || 0
                                          )
                                        )
                                      }
                                    </span>
                                    {" "}
                                    {
                                      item.rating
                                    }/5
                                  </td>

                                  <td>
                                    {
                                      item.category ||
                                      "Overall Experience"
                                    }
                                  </td>

                                  <td className="feedback-comment-cell">
                                    {
                                      item.feedback?.trim()
                                        ? item.feedback
                                        : "No written comment."
                                    }
                                  </td>

                                  <td>
                                    {
                                      formatFeedbackDate(
                                        item.createdAt
                                      )
                                    }
                                  </td>

                                </tr>

                              )
                            )
                          }

                        </tbody>

                      </table>

                    </div>

                  )
                }

              </div>

            </>

          )
      }

    </section>

  );
}


// ======================================================
// REPORTS
// ======================================================

function Reports() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isSuperAdmin = user.role === "super_admin";
  const reportTabs = new Set(['overview', 'assessment', 'counseling', 'referrals', 'transfers', 'feedback', 'inventory']);
  const reportTabFromUrl = new URLSearchParams(location.search).get('tab');
  const [activeReportTab, setActiveReportTab] = useState(() => reportTabs.has(reportTabFromUrl) ? reportTabFromUrl : 'overview');
  const chooseReportTab = id => {
    setActiveReportTab(id);
    navigate(screenRouteWithParams(location, { tab: id === 'overview' ? null : id }), { replace: true });
  };

  // MindTrack customizable report print controls (Counselor + Super Admin).
  // Selection only affects the browser's print stylesheet; it does not fetch
  // extra records, change the on-screen report, or bypass Firebase permissions.
  const printGroups = [
    { title: "Overview", options: [
      { id: "overview", label: "Key statistics" }
    ] },
    { title: "Assessment filters", options: [
      { id: "assessmentCollege", label: "By college / office" },
      { id: "assessmentProgram", label: "By program" },
      { id: "assessmentUserType", label: "By user type" },
      { id: "assessmentSex", label: "By sex" }
    ] },
    { title: "Counseling filters", options: [
      { id: "counselingCollege", label: "By college / office" },
      { id: "counselingProgram", label: "By program" },
      { id: "counselingUserType", label: "By user type" },
      { id: "counselingSex", label: "By sex" }
    ] },
    { title: "Referral filters", options: [
      { id: "referralOverview", label: "Referral statistics" },
      { id: "referralUrgency", label: "By urgency" },
      { id: "referralMonth", label: "Monthly trend" },
      { id: "referralYear", label: "By year level" },
      { id: "referralCollege", label: "By college" },
      { id: "referralProgram", label: "By program" },
      { id: "referralAge", label: "By age group" }
    ] },
    { title: "Counselor transfers", options: [{ id: "transferOverview", label: "Transfer statistics" }, { id: "transferStatus", label: "Transfer status" }] },
    ...(isSuperAdmin ? [{ title: "System feedback", options: [
      { id: "feedback", label: "Aggregate ratings and feedback (no personal comments)" }
    ] }] : [])
  ];
  const [selectedPrintSections, setSelectedPrintSections] = useState(() =>
    Object.fromEntries([
      "overview", "assessmentCollege", "assessmentProgram", "assessmentUserType",
      "assessmentSex", "counselingCollege", "counselingProgram",
      "counselingUserType", "counselingSex", "referralOverview",
      "referralUrgency", "referralMonth", "referralYear", "referralCollege", "referralProgram", "referralAge", "transferOverview", "transferStatus", "feedback"
    ].map(id => [id, true]))
  );
  const printOptions = printGroups.flatMap(group => group.options);
  const selectedPrintCount = printOptions.filter(option => selectedPrintSections[option.id]).length;
  const isPrintSectionSelected = id => selectedPrintSections[id] !== false;
  const printGroupSelected = ids => ids.some(isPrintSectionSelected);
  const togglePrintSection = (id, checked) =>
    setSelectedPrintSections(previous => ({ ...previous, [id]: checked }));
  const toggleAllPrintSections = checked =>
    setSelectedPrintSections(previous => ({
      ...previous,
      ...Object.fromEntries(printOptions.map(option => [option.id, checked]))
    }));

  // Report analytics are aggregated from authorized Firestore reads. No direct mutation of Firebase collections,
  // assessment answers, counseling messages, or student names are loaded.
  const { report, loading: reportsLoading, error: reportsError } = useReportsAnalytics();

  if (reportsLoading) {
    return (
      <>
        <PageTitle title="Reports and Filtering" subtitle="Assessment, counseling, referral, and transfer records with practical filters and summaries." />
        <section className="panel"><Empty text="Loading report filters and summaries from MindTrack..." /></section>
      </>
    );
  }

  if (reportsError) {
    return (
      <>
        <PageTitle title="Reports and Filtering" subtitle="Assessment, counseling, referral, and transfer records with practical filters and summaries." />
        <div className="error-box">
          {reportsError}
          <br />
          Reports could not load. Confirm that the Phase 4C SQL has been run and your account has report access.
        </div>
      </>
    );
  }

  const priorityLevels = [
    "Minimal / none", "Mild", "Moderate", "Moderately severe",
    "Severe", "Extremely Severe", "Unclassified"
  ];
  const priorityColors = {
    "Minimal / none": "#168a4b",
    Mild: "#65a30d",
    Moderate: "#c89412",
    "Moderately severe": "#ea7c16",
    Severe: "#dc3b2f",
    "Extremely Severe": "#991b1b",
    Unclassified: "#64748b"
  };

  function categorySort(a, b) {
    if (a.label === "Not specified") return 1;
    if (b.label === "Not specified") return -1;
    return a.label.localeCompare(b.label);
  }

  // These rows are already grouped by the database. Never aggregate
  // confidential individual records in the browser.
  function priorityBreakdown(dimension) {
    const grouped = new Map();
    report.assessmentBreakdown
      .filter(row => row.dimension === dimension)
      .forEach(row => {
        if (!grouped.has(row.label)) {
          grouped.set(row.label, {
            label: row.label,
            ...Object.fromEntries(priorityLevels.map(level => [level, 0]))
          });
        }
        const item = grouped.get(row.label);
        const level = priorityLevels.includes(row.priority) ? row.priority : "Unclassified";
        item[level] += row.count;
      });
    return [...grouped.values()].sort(categorySort);
  }

  function counselingBreakdown(dimension) {
    return report.counselingBreakdown
      .filter(row => row.dimension === dimension)
      .map(row => ({
        label: row.label,
        requests: row.requests,
        scheduledSessions: row.scheduledSessions
      }))
      .sort(categorySort);
  }

  function referralBreakdown(dimension) {
    return report.referralBreakdown
      .filter(row => row.dimension === dimension)
      .map(row => ({ label: row.label, count: row.count }))
      .sort(categorySort);
  }

  const demographicBreakdown = dimension => report.referralDemographics
    .filter(row => row.dimension === dimension)
    .map(row => ({ label: row.label, count: row.count }))
    .sort(categorySort);
  const transferByStatus = report.transferBreakdown;
  const transferStatusCount = status => transferByStatus.find(row => row.label === status)?.count || 0;
  const priorityByCollege = priorityBreakdown("college");
  const priorityByProgram = priorityBreakdown("program");
  const priorityBySex = priorityBreakdown("sex");
  const priorityByUserType = priorityBreakdown("userType");
  const counselingByCollege = counselingBreakdown("college");
  const counselingByProgram = counselingBreakdown("program");
  const counselingBySex = counselingBreakdown("sex");
  const counselingByUserType = counselingBreakdown("userType");
  const referralByStatus = referralBreakdown("status");
  const referralByUrgency = referralBreakdown("urgency");
  // Display readable month names without changing referral counts or chart order.
  const formatReferralMonthLabel = label => {
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(label ?? ""));
    if (!match) return label;
    const year = Number(match[1]);
    if (year < 1000) return label;
    return new Intl.DateTimeFormat("en-US", {
      month: "long",
      year: "numeric",
      timeZone: "UTC"
    }).format(new Date(Date.UTC(year, Number(match[2]) - 1, 1)));
  };
  const referralByMonth = referralBreakdown("month").map(row => ({
    ...row,
    label: formatReferralMonthLabel(row.label)
  }));

  const priorityTotals = Object.fromEntries(priorityLevels.map(level => [
    level,
    report.assessmentBreakdown
      .filter(row => row.dimension === "college" && row.priority === level)
      .reduce((sum, row) => sum + row.count, 0)
  ]));
  const scheduledSessions = report.scheduledTotal;
  const referralStatusCount = status =>
    referralByStatus.find(row => row.label === status)?.count || 0;
  const analyticsScope = isSuperAdmin
    ? "All colleges and offices"
    : `${user.department || "Counselor"} — currently assigned caseload and relevant referrals`;

  function AnalyticsLegend({
    series
  }) {

    return (

      <div className="analytics-legend">

        {series.map(
          item => (

            <span
              key={
                item.key
              }
            >

              <i
                style={{
                  background:
                    item.color
                }}
              />

              {
                item.label
              }

            </span>

          )
        )}

      </div>

    );
  }


  function AnalyticsBarChart({
    title,
    subtitle,
    rows,
    series,
    emptyText,
    printSectionId
  }) {

    const maxValue =
      Math.max(
        1,
        ...rows.flatMap(
          row =>
            series.map(
              item =>
                Number(
                  row[
                    item.key
                  ] ||
                  0
                )
            )
        )
      );


    return (

      <section className="panel analytics-chart-panel analytics-print-section" data-print-selected={isPrintSectionSelected(printSectionId) ? "true" : "false"}>

        <div className="analytics-chart-heading">

          <div>

            <h2>
              {title}
            </h2>

            <p>
              {subtitle}
            </p>

          </div>


          <AnalyticsLegend
            series={series}
          />

        </div>


        {rows.length === 0

          ? (

            <Empty
              text={emptyText}
            />

          )

          : (

            <div className="analytics-chart-list">

              {rows.map(
                row => (

                  <div
                    className="analytics-chart-category"
                    key={
                      row.label
                    }
                  >

                    <div className="analytics-chart-category-label">
                      {row.label}
                    </div>


                    <div className="analytics-chart-series">

                      {series.map(
                        item => {

                          const value =
                            Number(
                              row[
                                item.key
                              ] ||
                              0
                            );


                          return (

                            <div
                              className="analytics-chart-row"
                              key={
                                `${row.label}-${item.key}`
                              }
                            >

                              <span className="analytics-series-name">
                                {item.shortLabel || item.label}
                              </span>


                              <div className="analytics-bar-track">

                                <i
                                  className="analytics-bar-fill"
                                  style={{
                                    width:
                                      `${
                                        (
                                          value /
                                          maxValue
                                        ) *
                                        100
                                      }%`,

                                    background:
                                      item.color
                                  }}
                                />

                              </div>


                              <b>
                                {value}
                              </b>

                            </div>

                          );
                        }
                      )}

                    </div>

                  </div>

                )
              )}

            </div>

          )
        }

      </section>

    );
  }


  const prioritySeries =
    priorityLevels
      .filter(priority => priority !== "Unclassified" || priorityTotals.Unclassified > 0)
      .map(
      priority => ({
        key:
          priority,

        label:
          priority,

        color:
          priorityColors[
            priority
          ]
      })
    );


  const counselingSeries = [
    {
      key:
        "requests",

      label:
        "Counseling requests",

      shortLabel:
        "Requests",

      color:
        "#173f8f"
    },
    {
      key:
        "scheduledSessions",

      label:
        "Scheduled counseling",

      shortLabel:
        "Scheduled",

      color:
        "#6d48b5"
    }
  ];


  return (

    <div className="analytics-page">

      <style>
        {`
          .analytics-page {
            width: 100%;
          }

          .analytics-print-header {
            display: none;
          }

          .analytics-scope-card {
            display: flex;
            justify-content: space-between;
            gap: 16px;
            align-items: center;
            flex-wrap: wrap;
            margin-bottom: 18px;
            padding: 14px 18px;
            border: 1px solid #dfe3eb;
            border-radius: 14px;
            background: #ffffff;
          }

          .analytics-scope-card strong {
            display: block;
            margin-bottom: 3px;
            color: #172033;
          }

          .analytics-scope-card span,
          .analytics-scope-card small {
            color: #687084;
          }

          .analytics-section-heading {
            margin: 28px 0 10px;
          }

          .analytics-section-heading h2 {
            margin: 0 0 5px;
            color: #172033;
            font-size: 22px;
          }

          .analytics-section-heading p {
            margin: 0;
            color: #687084;
          }

          .analytics-chart-panel {
            break-inside: avoid;
          }

          .analytics-chart-heading {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 18px;
            flex-wrap: wrap;
            margin-bottom: 20px;
          }

          .analytics-chart-heading h2 {
            margin: 0 0 5px;
          }

          .analytics-chart-heading p {
            margin: 0;
            color: #687084;
            line-height: 1.45;
          }

          .analytics-legend {
            display: flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 8px 14px;
          }

          .analytics-legend span {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: #536174;
            font-size: 12px;
            font-weight: 700;
          }

          .analytics-legend i {
            width: 11px;
            height: 11px;
            border-radius: 3px;
            flex: 0 0 11px;
          }

          .analytics-chart-list {
            display: grid;
            gap: 18px;
          }

          .analytics-chart-category {
            display: grid;
            grid-template-columns: minmax(170px, 260px) 1fr;
            gap: 18px;
            align-items: start;
            padding: 14px 0;
            border-bottom: 1px solid #edf0f4;
          }

          .analytics-chart-category:last-child {
            border-bottom: 0;
          }

          .analytics-chart-category-label {
            color: #172033;
            font-size: 13px;
            font-weight: 800;
            line-height: 1.4;
            overflow-wrap: anywhere;
          }

          .analytics-chart-series {
            display: grid;
            gap: 8px;
          }

          .analytics-chart-row {
            display: grid;
            grid-template-columns: 78px minmax(120px, 1fr) 36px;
            gap: 10px;
            align-items: center;
          }

          .analytics-series-name {
            color: #687084;
            font-size: 11px;
            font-weight: 700;
          }

          .analytics-bar-track {
            height: 14px;
            overflow: hidden;
            border-radius: 999px;
            background: #edf0f5;
          }

          .analytics-bar-fill {
            display: block;
            min-width: 0;
            height: 100%;
            border-radius: 999px;
            transition: width 180ms ease;
          }

          .analytics-chart-row b {
            color: #172033;
            font-size: 12px;
            text-align: right;
          }

          .analytics-print-actions {
            display: flex;
            justify-content: flex-end;
            margin-top: 22px;
          }

          @media (max-width: 800px) {
            .analytics-chart-category {
              grid-template-columns: 1fr;
              gap: 10px;
            }

            .analytics-chart-row {
              grid-template-columns: 70px minmax(80px, 1fr) 32px;
            }
          }

          /* Custom print selection: only the selected aggregate report sections print. */
          .analytics-print-settings {
            margin-bottom: 20px;
            padding: 18px;
          }
          .analytics-print-settings-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 12px;
          }
          .analytics-print-settings-head h2 {
            margin: 0 0 5px;
            color: #173f8f;
            font-size: 18px;
          }
          .analytics-print-settings-head p {
            margin: 0;
            color: #64748b;
            font-size: 13px;
          }
          .analytics-print-settings-details {
            margin-top: 12px;
            border-top: 1px solid #e2e8f0;
            padding-top: 12px;
          }
          .analytics-print-settings-details summary {
            color: #173f8f;
            font-weight: 700;
            cursor: pointer;
          }
          .analytics-print-settings-actions {
            display: flex;
            gap: 8px;
            flex-wrap: wrap;
            margin: 14px 0;
          }
          .analytics-print-settings-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
            gap: 12px;
          }
          .analytics-print-settings-group {
            min-width: 0;
            margin: 0;
            padding: 12px;
            border: 1px solid #dbe5f2;
            border-radius: 12px;
          }
          .analytics-print-settings-group legend {
            padding: 0 4px;
            color: #173f8f;
            font-size: 13px;
            font-weight: 800;
          }
          .analytics-print-settings-option {
            display: flex;
            align-items: flex-start;
            gap: 9px;
            margin: 8px 0;
            color: #334155;
            font-size: 13px;
            line-height: 1.4;
            cursor: pointer;
          }
          .analytics-print-settings-option input {
            flex: 0 0 auto;
            width: 16px;
            height: 16px;
            margin-top: 2px;
            accent-color: #173f8f;
          }
          .analytics-print-privacy-note {
            margin: 12px 0 0;
            color: #64748b;
            font-size: 12px;
          }
          @media print {
            .analytics-print-settings,
            .analytics-print-section[data-print-selected="false"],
            .feedback-recent-section {
              display: none !important;
            }
          }

          @media print {
            .sidebar,
            .topbar,
            .analytics-print-actions {
              display: none !important;
            }

            .workspace {
              width: 100% !important;
              margin-left: 0 !important;
            }

            .content {
              max-width: none !important;
              padding: 0 !important;
            }

            .analytics-print-header {
              display: block !important;
              margin-bottom: 18px;
              padding-bottom: 12px;
              border-bottom: 2px solid #173f8f;
            }

            .analytics-print-header h1 {
              margin: 0 0 5px;
              font-size: 24px;
            }

            .analytics-print-header p {
              margin: 3px 0;
              color: #536174;
              font-size: 11px;
            }

            .page-title {
              display: none !important;
            }

            .analytics-scope-card,
            .stat-card,
            .analytics-chart-panel,
            .feedback-analytics-panel {
              box-shadow: none !important;
              break-inside: avoid !important;
              page-break-inside: avoid !important;
            }

            .analytics-chart-panel {
              margin-top: 14px !important;
              padding: 16px !important;
            }

            .analytics-section-heading {
              break-after: avoid;
              page-break-after: avoid;
            }

            .analytics-bar-fill,
            .analytics-legend i,
            .priority,
            .stat-card > div {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            .analytics-chart-category {
              grid-template-columns: 190px 1fr;
              gap: 12px;
              padding: 9px 0;
            }

            .analytics-chart-row {
              grid-template-columns: 64px 1fr 28px;
              gap: 7px;
            }

            .analytics-chart-heading {
              margin-bottom: 12px;
            }

            .analytics-chart-heading h2 {
              font-size: 16px;
            }

            .analytics-chart-heading p,
            .analytics-scope-card,
            .analytics-legend span {
              font-size: 10px;
            }
          }
        `}
      </style>


      <div className="analytics-print-header">

        <h1>
          MindTrack Reports and Filtering
        </h1>

        <p>
          Scope:
          {" "}
          {analyticsScope}
        </p>

      </div>


      <PageTitle
        title="Reports and Filtering"
        subtitle="Choose a report category below, then use the filters to keep the results focused and easier to review."
      />

      <nav className="analytics-report-tabs" aria-label="Report filtering categories">
        {[
          ["overview", "Overview"],
          ["assessment", "Assessment Cases"],
          ["counseling", "Counseling"],
          ["referrals", "Referrals"],
          ["transfers", "Counselor Transfers"],
          ["inventory", "Walk-in Counseling"],
          ...(isSuperAdmin ? [["feedback", "System Feedback"]] : [])
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={activeReportTab === id ? "active" : ""}
            aria-pressed={activeReportTab === id}
            onClick={() => chooseReportTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>


      <div className="analytics-scope-card">

        <div>

          <strong>
            Filter scope
          </strong>

          <span>
            {analyticsScope}
          </span>

        </div>


      </div>


      <section className="panel analytics-print-settings" aria-label="Customize printed report">
        <div className="analytics-print-settings-head">
          <div>
            <h2>Customize print</h2>
            <p>Choose which report sections to include when printing. Use the analytics tabs above for the on-screen view.</p>
          </div>
          <button
            type="button"
            className="primary-button"
            disabled={selectedPrintCount === 0}
            onClick={() => window.print()}
          >
            Print selected sections
          </button>
        </div>
        <details className="analytics-print-settings-details">
          <summary>Choose sections ({selectedPrintCount} of {printOptions.length} selected)</summary>
          <div className="analytics-print-settings-actions">
            <button type="button" className="secondary-button" onClick={() => toggleAllPrintSections(true)}>
              Select all
            </button>
            <button type="button" className="secondary-button" onClick={() => toggleAllPrintSections(false)}>
              Clear selection
            </button>
          </div>
          <div className="analytics-print-settings-grid">
            {printGroups.map(group => (
              <fieldset className="analytics-print-settings-group" key={group.title}>
                <legend>{group.title}</legend>
                {group.options.map(option => (
                  <label className="analytics-print-settings-option" key={option.id}>
                    <input
                      type="checkbox"
                      checked={isPrintSectionSelected(option.id)}
                      onChange={event => togglePrintSection(option.id, event.target.checked)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <p className="analytics-print-privacy-note">
            Printing includes aggregate analytics only. Do not distribute reports outside authorized PSU personnel.
          </p>
        </details>
      </section>

      <div className={`analytics-tab-panel ${activeReportTab === "inventory" ? "active" : ""}`}>
        <section className="panel inventory-reports-panel">
          <h2>Walk-in Counseling — Aggregate Report</h2>
          <p>Counts by counseling status. Super Admin reports never include private notes or counseling documentation.</p>
          <div className="stat-grid"><Stat title="Walk-in Counseling Cases" tone="primary" value={report.inventoryTotal||0} icon={<FileText />} /></div>
          <div className="inventory-report-counts">
            {(report.inventoryBreakdown||[]).map(row=><div key={row.label} className="inventory-report-count"><span>{row.label}</span><strong>{row.count}</strong></div>)}
          </div>
        </section>
      </div>

      <div className={`analytics-tab-panel ${activeReportTab === "overview" ? "active" : ""}`}>
      <div className="stat-grid analytics-print-section" data-print-selected={isPrintSectionSelected("overview") ? "true" : "false"}>

        <Stat
          title="Assessment cases"
          tone="primary"
          value={
            report.assessmentTotal
          }
          icon={
            <ClipboardList />
          }
        />


        <Stat
          title="Counseling requests"
          tone="indigo"
          value={
            report.counselingTotal
          }
          icon={
            <Calendar />
          }
        />


        <Stat
          title="Scheduled counseling"
          tone="info"
          value={
            scheduledSessions
          }
          icon={
            <Clock3 />
          }
        />


        <Stat
          title="Minimal / none"
          tone="low"
          value={
            priorityTotals["Minimal / none"] ||
            0
          }
          icon={
            <CheckCircle2 />
          }
        />


        <Stat
          title="Mild"
          tone="mild"
          value={
            priorityTotals.Mild ||
            0
          }
          icon={
            <Activity />
          }
        />


        <Stat
          title="Moderate"
          tone="moderate"
          value={
            priorityTotals.Moderate ||
            0
          }
          icon={
            <ClipboardList />
          }
        />


        <Stat
          title="Moderately severe"
          tone="moderately-severe"
          value={
            priorityTotals["Moderately severe"] ||
            0
          }
          icon={
            <Clock3 />
          }
        />


        <Stat
          title="Severe"
          tone="severe"
          value={
            priorityTotals.Severe ||
            0
          }
          icon={
            <AlertTriangle />
          }
        />


        <Stat
          title="Extremely Severe"
          tone="extreme"
          value={
            priorityTotals["Extremely Severe"] ||
            0
          }
          icon={
            <AlertTriangle />
          }
        />

        {priorityTotals.Unclassified > 0 && (
          <Stat title="Unclassified" tone="primary"
            value={priorityTotals.Unclassified} icon={<ClipboardList />} />
        )}

      </div>


      </div>

      <div className={`analytics-tab-panel ${activeReportTab === "assessment" ? "active" : ""}`}>
      <div className="analytics-section-heading analytics-print-section" data-print-selected={printGroupSelected(["assessmentCollege","assessmentProgram","assessmentUserType","assessmentSex"]) ? "true" : "false"}>

        <h2>
          Assessment Case Summary
        </h2>

        <p>
          Each submitted psychological assessment is counted once; unclassified records are shown separately.
        </p>

      </div>


      <AnalyticsBarChart
        printSectionId="assessmentCollege"
        title="Assessment severities by college / office"
        subtitle="Minimal / none, Mild, Moderate, Moderately severe, Severe, and Extremely Severe assessment cases for each college or office."
        rows={priorityByCollege}
        series={prioritySeries}
        emptyText="No assessment cases match the current college filter."
      />


      <AnalyticsBarChart
        printSectionId="assessmentProgram"
        title="Assessment severities by program"
        subtitle="Severity distribution for each academic program. Accounts without a program are grouped as No program / N/A."
        rows={priorityByProgram}
        series={prioritySeries}
        emptyText="No assessment cases match the current program filter."
      />


      <AnalyticsBarChart
        printSectionId="assessmentUserType"
        title="Assessment severities by user type"
        subtitle="Severity distribution for Student, Teaching, and Non-teaching users."
        rows={priorityByUserType}
        series={prioritySeries}
        emptyText="No assessment cases match the current user-type filter."
      />


      <AnalyticsBarChart
        printSectionId="assessmentSex"
        title="Assessment severities by sex"
        subtitle="Severity distribution using the Male/Female value stored in the user's public account profile."
        rows={priorityBySex}
        series={prioritySeries}
        emptyText="No assessment cases match the current sex filter."
      />


      </div>

      <div className={`analytics-tab-panel ${activeReportTab === "counseling" ? "active" : ""}`}>
      <div className="analytics-section-heading analytics-print-section" data-print-selected={printGroupSelected(["counselingCollege","counselingProgram","counselingUserType","counselingSex"]) ? "true" : "false"}>

        <h2>
          Counseling Summary
        </h2>

        <p>
          Each counseling request is counted once. Scheduled counseling includes requests currently marked Scheduled for counseling or Rescheduled.
        </p>

      </div>


      <AnalyticsBarChart
        printSectionId="counselingCollege"
        title="Counseling by college / office"
        subtitle="Total counseling requests and scheduled counseling records for each college or office."
        rows={counselingByCollege}
        series={counselingSeries}
        emptyText="No counseling records match the current college filter."
      />


      <AnalyticsBarChart
        printSectionId="counselingProgram"
        title="Counseling by program"
        subtitle="Counseling requests and scheduled counseling records grouped by academic program."
        rows={counselingByProgram}
        series={counselingSeries}
        emptyText="No counseling records match the current program filter."
      />


      <AnalyticsBarChart
        printSectionId="counselingUserType"
        title="Counseling by user type"
        subtitle="Counseling requests and scheduled counseling records for Student, Teaching, and Non-teaching users."
        rows={counselingByUserType}
        series={counselingSeries}
        emptyText="No counseling records match the current user-type filter."
      />


      <AnalyticsBarChart
        printSectionId="counselingSex"
        title="Counseling by sex"
        subtitle="Counseling requests and scheduled counseling records grouped by Male/Female account profile value."
        rows={counselingBySex}
        series={counselingSeries}
        emptyText="No counseling records match the current sex filter."
      />


      </div>

      <div className={`analytics-tab-panel ${activeReportTab === "referrals" ? "active" : ""}`}>
      <div className="analytics-section-heading analytics-print-section" data-print-selected={printGroupSelected(["referralUrgency","referralMonth","referralOverview"]) ? "true" : "false"}>
        <h2>Referral Summary</h2>
        <p>Referral counts are grouped by current status, urgency, and month (Philippine time). Counselor reports include referrals assigned to them or involving currently assigned students.</p>
      </div>

      <div className="stat-grid analytics-print-section" data-print-selected={isPrintSectionSelected("referralOverview") ? "true" : "false"}>
        <Stat title="Total referrals" tone="primary"
          value={report.referralTotal} icon={<Users />} />
        <Stat title="Received" tone="info"
          value={referralStatusCount("Received")} icon={<ClipboardList />} />
        <Stat title="Contacted" tone="indigo"
          value={referralStatusCount("Contacted")} icon={<MessageCircle />} />
        <Stat title="Completed" tone="low"
          value={referralStatusCount("Completed")} icon={<CheckCircle2 />} />
      </div>
      <AnalyticsBarChart
        printSectionId="referralUrgency"
        title="Referrals by urgency"
        subtitle="Referral urgency as recorded at submission."
        rows={referralByUrgency}
        series={[{ key: "count", label: "Referrals", color: "#a96c1a" }]}
        emptyText="No referral urgency data is available."
      />

      <AnalyticsBarChart
        printSectionId="referralMonth"
        title="Monthly referral trend"
        subtitle="Number of referrals submitted per calendar month (Asia/Manila)."
        rows={referralByMonth}
        series={[{ key: "count", label: "Referrals", color: "#0f766e" }]}
        emptyText="No monthly referral data is available."
      />



      {[
        ["referralYear", "yearLevel", "Referrals by year level", "Student year level recorded on the referral form."],
        ["referralCollege", "college", "Referrals by college", "College recorded for the referred person."],
        ["referralProgram", "program", "Referrals by program", "Academic program recorded on the referral."],
        ["referralAge", "ageGroup", "Referrals by age group", "Age at referral submission; missing ages are grouped separately."]
      ].map(([id, dimension, title, subtitle]) => (
        <AnalyticsBarChart key={id} printSectionId={id} title={title} subtitle={subtitle}
          rows={demographicBreakdown(dimension)}
          series={[{ key: "count", label: "Referrals", color: "#2563eb" }]}
          emptyText="No referral demographic data is available." />
      ))}

      </div>

      <div className={`analytics-tab-panel ${activeReportTab === "transfers" ? "active" : ""}`}>
      <div className="analytics-section-heading analytics-print-section" data-print-selected={printGroupSelected(["transferOverview", "transferStatus"]) ? "true" : "false"}>
        <h2>Counselor Transfer Summary</h2>
        <p>Transfer requests and their current statuses. Approved transfers are counted separately from pending requests.</p>
      </div>
      <div className="stat-grid analytics-print-section" data-print-selected={isPrintSectionSelected("transferOverview") ? "true" : "false"}>
        <Stat title="Total transfer requests" value={report.transferTotal} tone="primary" icon={<Users />} />
        <Stat title="Approved" value={transferStatusCount("Approved")} tone="low" icon={<CheckCircle2 />} />
        <Stat title="Pending" value={transferStatusCount("Pending")} tone="info" icon={<ClipboardList />} />
        <Stat title="Cancelled" value={transferStatusCount("Cancelled")} tone="high" icon={<ClipboardList />} />
      </div>
      <AnalyticsBarChart printSectionId="transferStatus" title="Transfer requests by status"
        subtitle="Current status of counselor transfer requests."
        rows={transferByStatus} series={[{ key: "count", label: "Requests", color: "#0f766e" }]}
        emptyText="No counselor transfer requests are available." />

      </div>

      {isSuperAdmin && (
        <div className={`analytics-tab-panel ${activeReportTab === "feedback" ? "active" : ""}`}>
          <div className="analytics-print-section" data-print-selected={isPrintSectionSelected("feedback") ? "true" : "false"}>
            <FeedbackAnalytics />
          </div>
        </div>
      )}

    </div>

  );
}


// ======================================================
// REUSABLE COMPONENTS
// ======================================================

function PageTitle({
  title,
  subtitle
}) {

  return (

    <div className="page-title">

      <h1>
        {title}
      </h1>

      <p>
        {subtitle}
      </p>

    </div>

  );

}


function Stat({
  title,
  value,
  icon,
  danger,
  warning,
  tone
}) {

  const resolvedTone =
    tone ||
    (
      danger
        ? "critical"
        : warning
          ? "high"
          : "primary"
    );


  return (

    <div
      className={
        `stat-card stat-card-${resolvedTone}`
      }
    >

      <div>
        {icon}
      </div>

      <span>
        {title}
      </span>

      <strong>
        {value}
      </strong>

    </div>

  );

}


function ActionLink({
  href,
  title,
  text,
  icon: Icon
}) {

  return (

    <a
      href={href}
      className="action-card"
    >

      {Icon && (

        <span className="action-card-icon">
          <Icon
            size={28}
            strokeWidth={2.2}
          />
        </span>

      )}


      <span className="action-card-copy">

        <strong>
          {title}
        </strong>

        <p>
          {text}
        </p>

      </span>

    </a>

  );

}


function Empty({
  text
}) {

  return (

    <div className="empty">
      {text}
    </div>

  );

}


// ======================================================
// ASSESSMENT ACCOUNT TABLE
// Counselor / Super Admin
// One account per row; scores stay inside Review.
// ======================================================

function AssessmentAccountTable({
  rows,
  onSelect,
  showCollege = false
}) {

  if (!rows.length) {

    return (
      <Empty
        text="No assessment cases yet."
      />
    );

  }


  return (

    <div className="table-wrap assessment-account-table-wrap" role="region" aria-label="Assessment Cases" tabIndex={0}>

      <table role="table" className="assessment-account-table" data-show-college={showCollege}>

        <thead role="rowgroup">

          <tr role="row">

            <th role="columnheader" scope="col">
              User
            </th>


            {showCollege && (

              <th role="columnheader" scope="col">
                College / Office
              </th>

            )}


            <th role="columnheader" scope="col">
              Program
            </th>


            <th role="columnheader" scope="col">
              Latest Severity
            </th>


            <th role="columnheader" scope="col">
              Latest Status
            </th>


            <th role="columnheader" scope="col">
              Assessments
            </th>


            <th role="columnheader" scope="col">
              Action
            </th>

          </tr>

        </thead>


        <tbody role="rowgroup">

          {rows.map(
            row => (

              <tr role="row"
                key={
                  row.assessmentOwnerKey ||
                  row.ownerId ||
                  row.id
                }
              >

                <td role="cell" data-label="User">

                  <strong className="assessment-account-name">
                    {
                      row.ownerName ||
                      "User"
                    }
                  </strong>

                </td>


                {showCollege && (

                  <td role="cell" data-label="College / Office">
                    <span className="assessment-account-college">
                      {
                        counselorCollegeLabel(
                          row.department
                        )
                      }
                    </span>
                  </td>

                )}


                <td role="cell" data-label="Program">
                  <span className="assessment-account-program">
                    {
                      counselorProgramLabel(
                        row.program
                      )
                    }
                  </span>
                </td>


                <td role="cell" data-label="Latest Severity">

                  <span
                    className={
                      priorityClassName(
                        row.priority
                      )
                    }
                  >
                    {
                      row.priority ||
                      "No severity"
                    }
                  </span>

                </td>


                <td role="cell" data-label="Latest Status">
                  <span className="assessment-case-status-pill">
                    {
                      assessmentCaseStatusDisplayLabel(
                        row.status
                      )
                    }
                  </span>
                </td>


                <td role="cell" data-label="Assessments">

                  <span className="assessment-count-badge">
                    {
                      row.assessmentCount ||
                      1
                    }
                  </span>

                </td>


                <td role="cell" data-label="Action">

                  <button

                    type="button"

                    className="text-button assessment-review-button"

                    onClick={
                      () =>
                        onSelect(
                          row
                        )
                    }

                  >
                    Review
                  </button>

                </td>

              </tr>

            )
          )}

        </tbody>

      </table>

    </div>

  );
}


// ======================================================
// CASE TABLE
// ======================================================

function CaseTable({
  rows,
  onSelect,
  showCollege = false
}) {

  if (!rows.length) {

    return (
      <Empty
        text="No records yet."
      />
    );

  }


  return (

    <div className="table-wrap">

      <table>


        <thead>

          <tr>

            <th>
              User
            </th>

            {showCollege && (

              <th>
                College / Office
              </th>

            )}

            <th>
              Program
            </th>

            <th>
              WHO-5
            </th>

            <th>
              PHQ-9
            </th>

            <th>
              GAD-7
            </th>

            <th>
              DASS-21
            </th>

            <th>
              Assessment Severity
            </th>

            <th>
              Status
            </th>

            {onSelect && (

              <th>
                Action
              </th>

            )}

          </tr>

        </thead>


        <tbody>


          {rows.map(
            row => {

              const standardized =
                Boolean(
                  row.instrumentResults
                );


              return (

                <tr
                  key={
                    row.id
                  }
                >

                  <td>

                    {
                      row.ownerName ||
                      "Current user"
                    }

                  </td>


                  {showCollege && (

                    <td>

                      {
                        counselorCollegeLabel(
                          row.department
                        )
                      }

                    </td>

                  )}


                  <td>

                    {
                      counselorProgramLabel(
                        row.program
                      )
                    }

                  </td>


                  <td>

                    {standardized

                      ? (
                        <>
                          {
                            row.instrumentResults
                              ?.who5
                              ?.percentageScore
                          }/100
                        </>
                      )

                      : (
                        row.score ??
                        "—"
                      )
                    }

                  </td>


                  <td>

                    {standardized

                      ? (
                        <>
                          {
                            row.instrumentResults
                              ?.phq9
                              ?.totalScore
                          }/27
                        </>
                      )

                      : "—"
                    }

                  </td>


                  <td>

                    {standardized

                      ? (
                        <>
                          {
                            row.instrumentResults
                              ?.gad7
                              ?.totalScore
                          }/21
                        </>
                      )

                      : "—"
                    }

                  </td>

                  <td>

                    {standardized &&
                    row.instrumentResults
                      ?.dass21

                      ? (
                        row.instrumentResults
                          .dass21
                          .depression

                          ? (

                            <div className="dass21-table-scores">

                              <span>
                                D:
                                {" "}
                                {
                                  row.instrumentResults
                                    .dass21
                                    .depression
                                    .adjustedScore
                                }/42
                              </span>

                              <span>
                                A:
                                {" "}
                                {
                                  row.instrumentResults
                                    .dass21
                                    .anxiety
                                    .adjustedScore
                                }/42
                              </span>

                              <span>
                                S:
                                {" "}
                                {
                                  row.instrumentResults
                                    .dass21
                                    .stress
                                    .adjustedScore
                                }/42
                              </span>

                            </div>

                          )

                          : (
                            <>
                              Legacy:
                              {" "}
                              {
                                row.instrumentResults
                                  .dass21
                                  .totalScore ??
                                "—"
                              }/63
                            </>
                          )
                      )

                      : "—"
                    }

                  </td>


                  <td>

                    <span
                      className={
                        priorityClassName(
                          row.priority
                        )
                      }
                    >

                      {
                        row.priority ||
                        "—"
                      }

                    </span>

                  </td>


                  <td>
                    {
                      assessmentCaseStatusLabel(
                        row.status
                      )
                    }
                  </td>


                  {onSelect && (

                    <td>

                      <button

                        className="text-button"

                        onClick={
                          () =>
                            onSelect(
                              row
                            )
                        }

                      >

                        Review

                      </button>

                    </td>

                  )}

                </tr>

              );
            }
          )}

        </tbody>

      </table>

    </div>

  );

}


// ======================================================
// APP ROUTES
// ======================================================

export default function App() {
  const { user } = useAuth();
  const staffReferralOnly = REFERRAL_USER_ROLE_VALUES.includes(
    String(user?.role || "").trim().toLowerCase()
  );

  // Layout.jsx is unchanged. This role-scoped class hides only the two
  // restricted sidebar links; RoleProtected blocks direct URL access.
  useEffect(() => {
    document.body.classList.toggle(
      "mindtrack-staff-referrals-only",
      staffReferralOnly
    );
    return () => {
      document.body.classList.remove("mindtrack-staff-referrals-only");
    };
  }, [staffReferralOnly]);

  return (
    <>
      <PWAStatus />

      <Routes>


      {/* PUBLIC HOME PAGE */}

      <Route

        path="/"

        element={
          <PrivacyEntryModal><Home /></PrivacyEntryModal>
        }

      />


      <Route path="/privacy-notice" element={<PrivacyNotice />} />
      <Route path="/privacy-policy" element={<PrivacyNotice />} />

      {/* PUBLIC LOGIN */}

      <Route

        path="/login"

        element={
          <Login />
        }

      />


      {/* PUBLIC REGISTRATION */}

      <Route

        path="/register"

        element={
          <Register />
        }

      />


     
{/* PUBLIC EMAIL CONFIRMATION */}
<Route
  path="/auth/confirm"
  element={<EmailConfirmation />}
/>

<Route
  path="/confirm-email"
  element={<EmailConfirmation />}
/>


      {/* PUBLIC PASSWORD RECOVERY */}
      <Route
        path="/forgot-password"
        element={<ForgotPassword />}
      />

      <Route
        path="/reset-password"
        element={<ResetPassword />}
      />


      {/* PROTECTED MINDTRACK PAGES */}

      <Route

        path="/*"

        element={

          <Protected>

            <Layout>

              <Routes>


                <Route

                  path="/dashboard"

                  element={
                    <DashboardRoute />
                  }

                />


                <Route

                  path="/assessment"

                  element={
                    <RoleProtected
                      allowedRoles={["student"]}
                    >
                      <Assessment />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/results"

                  element={
                    <RoleProtected
                      allowedRoles={["student"]}
                    >
                      <Monitoring />
                    </RoleProtected>
                  }

                />


                <Route
                  path="/monitoring"
                  element={<Navigate to="/results" replace />}
                />


                <Route

                  path="/notifications"

                  element={
                    <Notifications />
                  }

                />


                <Route

                  path="/consultations"

                  element={
                    <RoleProtected
                      allowedRoles={["student"]}
                    >
                      <Consultations />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/referrals"

                  element={
                    <RoleProtected
                      allowedRoles={[...REFERRAL_USER_ROLE_VALUES, "counselor", "super_admin"]}
                    >
                      <Referrals />
                    </RoleProtected>
                  }

                />

                <Route

                  path="/feedback"

                  element={
                    <RoleProtected
                      allowedRoles={GENERAL_USER_ROLE_VALUES}
                    >
                      <Feedback />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/profile"

                  element={
                    <Profile />
                  }

                />

                <Route

                  path="/user-profiles"

                  element={
                    <RoleProtected
                      allowedRoles={["counselor", "super_admin"]}
                    >
                      <UserProfiles />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/history"

                  element={
                    <RoleProtected
                      allowedRoles={GENERAL_USER_ROLE_VALUES}
                    >
                      <History />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/cases"

                  element={
                    <RoleProtected
                      allowedRoles={["counselor", "super_admin"]}
                    >
                      <Cases />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/counseling-requests"

                  element={
                    <RoleProtected
                      allowedRoles={["counselor", "super_admin"]}
                    >
                      <CounselingRequestsManagement />
                    </RoleProtected>
                  }

                />


                <Route
                  path="/individual-inventory"
                  element={<RoleProtected allowedRoles={["counselor", "super_admin"]}><IndividualInventory /></RoleProtected>}
                />

                <Route
                  path="/transfers"
                  element={
                    <RoleProtected allowedRoles={["counselor"]}>
                      <CounselorTransfers />
                    </RoleProtected>
                  }
                />


                <Route

                  path="/schedule"

                  element={
                    <RoleProtected
                      allowedRoles={["counselor", "super_admin"]}
                    >
                      <Schedule />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/accounts"

                  element={
                    <RoleProtected
                      allowedRoles={["super_admin"]}
                    >
                      <Accounts />
                    </RoleProtected>
                  }

                />


                <Route

                  path="/reports"

                  element={
                    <RoleProtected
                      allowedRoles={["counselor", "super_admin"]}
                    >
                      <Reports />
                    </RoleProtected>
                  }

                />


                <Route

                  path="*"

                  element={

                    <Navigate

                      to="/dashboard"

                      replace

                    />

                  }

                />


              </Routes>

            </Layout>

          </Protected>

        }


      />


      </Routes>
    </>
  );

}