import { profileCounselingSchedule } from "../utils/profileCounselingScheduleV55.mjs";
import React, {
  useEffect,
  useMemo,
  useState
} from "react";

import {
  Calendar,
  Clock3,
  FileText,
  X
} from "lucide-react";

import { getMindTrackProfileBundle } from "../services/profileService";
import { listCaseSessions, getSessionPrivateNotes } from "../services/sessionService";

import {
  dass21Choices,
  dass21Questions,
  gad7Choices,
  gad7Questions,
  phq9Choices,
  phq9Questions,
  who5Choices,
  who5Questions
} from "../utils/assessment";


function useMindTrackProfileBundle(profile) {
  const [data, setData] = useState({
    assessments: [], consultations: [], sessionNotes: [],
    privateProfile: null, counselingProfile: null
  });
  const [loading, setLoading] = useState(Boolean(profile?.id));
  const [error, setError] = useState("");

  useEffect(() => {
    if (!profile?.id) {
      setData({ assessments: [], consultations: [], sessionNotes: [],
        privateProfile: null, counselingProfile: null });
      setLoading(false);
      setError("");
      return undefined;
    }
    let active = true;
    let requestVersion = 0;
    async function load() {
      const version = ++requestVersion;
      setLoading(true);
      try {
        const next = await getMindTrackProfileBundle(profile);
        if (!active || version !== requestVersion) return;
        setData(next);
        setError("");
      } catch (loadError) {
        if (!active || version !== requestVersion) return;
        console.error("Unable to load Firebase user profile details:", loadError);
        setData({ assessments: [], consultations: [], sessionNotes: [],
          privateProfile: null, counselingProfile: null });
        setError(loadError?.message || "Unable to load this user profile.");
      } finally {
        if (active && version === requestVersion) setLoading(false);
      }
    }
    function refresh() { if (active) void load(); }
    void load();
    if (typeof window !== "undefined") {
      window.addEventListener("mindtrack:counseling-changed", refresh);
      window.addEventListener("mindtrack:inventory-changed", refresh);
      window.addEventListener("focus", refresh);
    }
    return () => {
      active = false;
      requestVersion += 1;
      if (typeof window !== "undefined") {
        window.removeEventListener("mindtrack:counseling-changed", refresh);
        window.removeEventListener("mindtrack:inventory-changed", refresh);
        window.removeEventListener("focus", refresh);
      }
    };
  }, [profile?.id, profile?.assignedCounselorId, profile?.transferActive]);

  return { ...data, notesLoading: loading, profileError: error,
    privateProfileError: "", sessionNotesError: "" };
}

function formatDate(dateKey) {

  if (!dateKey) {
    return "No date";
  }


  const date =
    new Date(
      `${dateKey}T00:00:00`
    );


  if (
    Number.isNaN(
      date.getTime()
    )
  ) {

    return dateKey;
  }


  return date.toLocaleDateString(
    "en-PH",
    {
      month: "short",
      day: "numeric",
      year: "numeric"
    }
  );
}


function formatTimestamp(value) {

  if (!value) {
    return "Not yet saved";
  }


  let timestamp = 0;


  if (
    typeof value.toMillis ===
    "function"
  ) {

    timestamp =
      value.toMillis();

  } else if (
    typeof value.seconds ===
    "number"
  ) {

    timestamp =
      value.seconds * 1000;

  } else {

    timestamp =
      new Date(
        value
      ).getTime();
  }


  if (
    !timestamp ||
    Number.isNaN(timestamp)
  ) {

    return "Not yet saved";
  }


  return new Date(
    timestamp
  ).toLocaleString(
    "en-PH"
  );
}


function normalizeCounselingStatus(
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


function consultationSortValue(
  row
) {

  if (
    row?.date
  ) {

    const timeText =
      String(
        row.time ||
        ""
      ).trim();


    const match =
      timeText.match(
        /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i
      );


    if (match) {

      let hours =
        Number(
          match[1]
        );


      const minutes =
        Number(
          match[2]
        );


      const period =
        match[3]
          .toUpperCase();


      if (
        period ===
          "PM" &&
        hours !==
          12
      ) {

        hours +=
          12;
      }


      if (
        period ===
          "AM" &&
        hours ===
          12
      ) {

        hours =
          0;
      }


      const date =
        new Date(
          `${row.date}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`
        );


      if (
        !Number.isNaN(
          date.getTime()
        )
      ) {

        return date.getTime();
      }
    }


    const dateOnly =
      new Date(
        `${row.date}T00:00:00`
      );


    if (
      !Number.isNaN(
        dateOnly.getTime()
      )
    ) {

      return dateOnly.getTime();
    }
  }


  return (
    recordTimestampMillis(
      row?.updatedAt
    ) ||
    recordTimestampMillis(
      row?.createdAt
    )
  );
}


export default function UserProfileFullScreen({
  profile,
  currentUser,
  onClose,
  onTransferUser = null,
  transferCounselors = [],

  displayRole = role => {

    const value =
      String(
        role ||
        ""
      ).trim();


    if (
      value ===
      "student"
    ) {
      return "Student";
    }


    if (
      value ===
        "teaching" ||
      value ===
        "faculty"
    ) {
      return "Teaching";
    }


    if (
      value ===
        "non_teaching" ||
      value ===
        "personnel"
    ) {
      return "Non-teaching";
    }


    if (
      value ===
      "counselor"
    ) {
      return "Counselor";
    }


    if (
      value ===
      "super_admin"
    ) {
      return "Super Admin";
    }


    return value ||
      "Not provided";
  },

  displayValue = value => {

    const text =
      String(
        value ??
        ""
      ).trim();


    return text ||
      "Not provided";
  }
}) {

  const {
    assessments, consultations, sessions, walkIns, sessionNotes, sessionNotesError,
    counselingProfile, privateProfile, privateProfileError,
    notesLoading, profileError
  } = useMindTrackProfileBundle(profile);

  const [selectedHistorySessionId, setSelectedHistorySessionId] = useState("");
  const [historySessions, setHistorySessions] = useState([]);
  const [historySessionsLoading, setHistorySessionsLoading] = useState(false);
  const [historySessionsError, setHistorySessionsError] = useState("");
  const [selectedHistoryFollowupId, setSelectedHistoryFollowupId] = useState("");
  const [historyFollowupNotes, setHistoryFollowupNotes] = useState(null);
  const [historyFollowupNotesLoading, setHistoryFollowupNotesLoading] = useState(false);
  const [historyFollowupNotesError, setHistoryFollowupNotesError] = useState("");

  const [selectedAssessmentHistoryId, setSelectedAssessmentHistoryId] = useState("");
  const [profileTransferTargetId, setProfileTransferTargetId] = useState("");
  const [caseHistoryDraft, setCaseHistoryDraft] = useState("");
  const [sessionSummaryDraft, setSessionSummaryDraft] = useState("");
  const [observationDraft, setObservationDraft] = useState("");
  const [recommendationsDraft, setRecommendationsDraft] = useState("");

  useEffect(() => { setProfileTransferTargetId(""); }, [profile?.id]);

  useEffect(
    () => {

      function closeOnEscape(
        event
      ) {

        if (
          event.key ===
          "Escape"
        ) {

          if (selectedAssessmentHistoryId) {
            setSelectedAssessmentHistoryId(
              ""
            );
            return;
          }

          if (selectedHistorySessionId) {
            setSelectedHistorySessionId(
              ""
            );
            return;
          }

          onClose();
        }
      }


      const previousOverflow =
        document.body.style.overflow;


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

    [
      onClose,
      selectedAssessmentHistoryId,
      selectedHistorySessionId
    ]
  );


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
      return String(value);
    }


    return matchedChoice.helper
      ? `${matchedChoice.label} — ${matchedChoice.helper}`
      : matchedChoice.label;
  }


  function renderProfileAssessmentAnswerGroup(
    title,
    questions,
    choices,
    row
  ) {

    return (

      <section className="profile-assessment-answer-group">

        <h5>
          {title}
        </h5>


        <div className="profile-assessment-answer-list">

          {questions.map(
            (
              question,
              index
            ) => (

              <div
                className="profile-assessment-answer-item"
                key={
                  question.id
                }
              >

                <p>
                  <span>
                    {index + 1}.
                  </span>
                  {" "}
                  {question.text}
                </p>

                <strong>
                  {
                    assessmentAnswerLabel(
                      row.answers?.[
                        question.id
                      ],
                      choices
                    )
                  }
                </strong>

              </div>

            )
          )}

        </div>

      </section>

    );
  }


  const sortedAssessments =
    useMemo(
      () =>
        [...assessments]
          .sort(
            (
              a,
              b
            ) =>
              recordTimestampMillis(
                b.createdAt
              ) -
              recordTimestampMillis(
                a.createdAt
              )
          ),
      [
        assessments
      ]
    );


  const latestAssessment =
    sortedAssessments[0] ||
    null;


  const selectedAssessmentHistory =
    sortedAssessments.find(
      row =>
        row.id ===
        selectedAssessmentHistoryId
    ) ||
    null;


  const priority =
    latestAssessment?.priority ||
    "No Assessment";


  const priorityClass =
    latestAssessment?.priority
      ? String(
          latestAssessment.priority
        )
          .trim()
          .toLowerCase()
      : "none";


  const isSuperAdmin =
    currentUser.role ===
    "super_admin";


  const isSameDepartmentCounselor =
    currentUser.role ===
      "counselor" &&
    currentUser.department ===
      profile.department;


  // counselingProfiles is authoritative once a case/transfer record exists.
  // Before that, newly registered students may already have an automatic
  // college-based counselor assignment stored on their public user profile.
  const assignedCounselorId =
    counselingProfile
      ?.assignedCounselorId ||
    profile.assignedCounselorId ||
    "";


  const assignedCounselorDepartment =
    counselingProfile
      ?.assignedCounselorDepartment ||
    profile.assignedCounselorDepartment ||
    "";


  const isCurrentAssignedCounselor =
    currentUser.role ===
      "counselor" &&
    assignedCounselorId ===
      currentUser.id;


  const isPreviousAssignedCounselor =
    currentUser.role ===
      "counselor" &&
    !isCurrentAssignedCounselor &&
    (
      (
        Array.isArray(
          counselingProfile
            ?.previousCounselorIds
        ) &&
        counselingProfile.previousCounselorIds.includes(
          currentUser.id
        )
      )
      ||
      counselingProfile
        ?.transferredFromCounselorId ===
        currentUser.id
    );


  const isTransferred =
    Boolean(
      assignedCounselorId &&
      assignedCounselorDepartment &&
      profile.department &&
      assignedCounselorDepartment !==
        profile.department
    );


  const assignedCounselorLabel =
    counselingProfile
      ?.assignedCounselorName
      ||
    profile.assignedCounselorName
      || (
        assignedCounselorId
          ? "Assigned counselor"
          : "Not assigned yet"
      );


  const upcomingSchedules = useMemo(
    () => profileCounselingSchedule(consultations, sessions, walkIns, profile.id),
    [consultations, sessions, walkIns, profile.id]
  );

  const transferableConsultation =
    useMemo(
      () =>
        [...consultations]
          .filter(
            row =>
              currentUser.role ===
                "counselor" &&
              row.assignedCounselorId ===
                currentUser.id &&
              normalizeCounselingStatus(
                row.status
              ) !==
                "Terminated"
          )
          .sort(
            (
              first,
              second
            ) =>
              recordTimestampMillis(
                second.updatedAt ||
                second.createdAt
              ) -
              recordTimestampMillis(
                first.updatedAt ||
                first.createdAt
              )
          )[0] ||
        null,
      [
        consultations,
        currentUser.id,
        currentUser.role
      ]
    );


  const previousCounselorIds =
    Array.isArray(
      counselingProfile
        ?.previousCounselorIds
    )
      ? counselingProfile.previousCounselorIds
      : [];


  const currentCounselorTransferredUserBefore =
    currentUser.role ===
      "counselor" &&
    previousCounselorIds.includes(
      currentUser.id
    );


  const pendingConsultationTransfer =
    consultations.find(
      row =>
        row.assignedCounselorId ===
          currentUser.id &&
        row.transferStatus ===
          "Pending approval"
    ) ||
    null;


  const profileTransferPending =
    counselingProfile
      ?.profileTransferStatus ===
      "Pending approval" ||
    pendingConsultationTransfer
      ?.transferStatus ===
      "Pending approval";


  const canTransferFromProfile =
    currentUser.role ===
      "counselor" &&
    typeof onTransferUser ===
      "function" &&
    !notesLoading &&
    !profileTransferPending &&
    !Boolean(counselingProfile?.transferActive || profile.transferActive) &&
    !currentCounselorTransferredUserBefore &&
    (
      isCurrentAssignedCounselor ||
      (
        !assignedCounselorId &&
        isSameDepartmentCounselor
      )
    );


  const availableTransferCounselors =
    (
      Array.isArray(
        transferCounselors
      )
        ? transferCounselors
        : []
    )
      .filter(
        counselor =>
          counselor?.id &&
          counselor.id !==
            currentUser.id &&
          !previousCounselorIds.includes(
            counselor.id
          ) &&
          counselor.active !==
            false
      )
      .sort(
        (first, second) =>
          String(
            first.name ||
            ""
          ).localeCompare(
            String(
              second.name ||
              ""
            )
          )
      );


  const terminatedSessions =
    useMemo(
      () =>
        consultations
          .filter(
            row =>
              normalizeCounselingStatus(
                row.status
              ) ===
              "Terminated"
          )
          .sort((first, second) =>
            consultationSortValue(second) - consultationSortValue(first)
          ),
      [
        consultations
      ]
    );


  const notesByConsultationId =
    useMemo(
      () =>
        new Map(
          sessionNotes.map(
            note => [
              note.consultationId ||
              note.id,
              note
            ]
          )
        ),
      [
        sessionNotes
      ]
    );


  const consultationsById =
    useMemo(
      () =>
        new Map(
          consultations.map(
            row => [
              row.id,
              row
            ]
          )
        ),
      [
        consultations
      ]
    );


  const latestSessionNote =
    useMemo(
      () =>
        [...sessionNotes]
          .sort(
            (
              first,
              second
            ) => {

              const firstSession =
                consultationsById.get(
                  first.consultationId ||
                  first.id
                );


              const secondSession =
                consultationsById.get(
                  second.consultationId ||
                  second.id
                );


              const firstSessionNumber =
                Number(
                  firstSession
                    ?.sessionNumber ||
                  0
                ) ||
                0;


              const secondSessionNumber =
                Number(
                  secondSession
                    ?.sessionNumber ||
                  0
                ) ||
                0;


              if (
                firstSessionNumber &&
                secondSessionNumber &&
                firstSessionNumber !==
                  secondSessionNumber
              ) {

                return (
                  secondSessionNumber -
                  firstSessionNumber
                );
              }


              const firstSessionTime =
                consultationSortValue(
                  firstSession ||
                  {}
                );


              const secondSessionTime =
                consultationSortValue(
                  secondSession ||
                  {}
                );


              if (
                firstSessionTime !==
                secondSessionTime
              ) {

                return (
                  secondSessionTime -
                  firstSessionTime
                );
              }


              return (
                recordTimestampMillis(
                  second.updatedAt ||
                  second.createdAt
                ) -
                recordTimestampMillis(
                  first.updatedAt ||
                  first.createdAt
                )
              );
            }
          )[0] ||
        null,
      [
        sessionNotes,
        consultationsById
      ]
    );


  const latestSessionForNote =
    latestSessionNote
      ? consultationsById.get(
          latestSessionNote.consultationId ||
          latestSessionNote.id
        ) ||
        null
      : null;


  const selectedHistorySession =
    terminatedSessions.find(
      row =>
        row.id ===
        selectedHistorySessionId
    ) ||
    null;


  // Load follow-ups only for the selected request, never by student name.
  useEffect(() => {
    let active = true;
    setHistorySessions([]);
    setHistorySessionsError("");
    setSelectedHistoryFollowupId("");
    if (!selectedHistorySessionId) { setHistorySessionsLoading(false); return () => { active = false; }; }
    setHistorySessionsLoading(true);
    listCaseSessions(selectedHistorySessionId)
      .then(rows => { if (active) setHistorySessions(Array.isArray(rows) ? rows : []); })
      .catch(error => { if (active) setHistorySessionsError(error?.message || "Unable to load counseling sessions."); })
      .finally(() => { if (active) setHistorySessionsLoading(false); });
    return () => { active = false; };
  }, [selectedHistorySessionId]);

  useEffect(() => {
    let active = true;
    setHistoryFollowupNotes(null);
    setHistoryFollowupNotesError("");
    if (!selectedHistoryFollowupId || !isCurrentAssignedCounselor) { setHistoryFollowupNotesLoading(false); return () => { active = false; }; }
    setHistoryFollowupNotesLoading(true);
    getSessionPrivateNotes(selectedHistoryFollowupId)
      .then(notes => { if (active) setHistoryFollowupNotes(notes || {}); })
      .catch(error => { if (active) setHistoryFollowupNotesError(error?.message || "Unable to load private notes."); })
      .finally(() => { if (active) setHistoryFollowupNotesLoading(false); });
    return () => { active = false; };
  }, [selectedHistoryFollowupId, isCurrentAssignedCounselor]);

  const selectedHistoryRequestNumber = selectedHistorySession
    ? terminatedSessions.length - terminatedSessions.findIndex(row => row.id === selectedHistorySession.id)
    : null;

  const selectedHistoryNote =
    selectedHistorySession
      ? notesByConsultationId.get(
          selectedHistorySession.id
        ) ||
        null
      : null;


  useEffect(
    () => {

      setCaseHistoryDraft(
        latestSessionNote
          ?.caseHistory ||
        ""
      );


      setSessionSummaryDraft(
        latestSessionNote
          ?.counselingSessionSummary ||
        ""
      );


      setObservationDraft(
        latestSessionNote
          ?.counselorObservation ||
        ""
      );


      setRecommendationsDraft(
        latestSessionNote
          ?.recommendedActions ||
        ""
      );

    },
    [
      latestSessionNote
    ]
  );


  return (

    <div
      className="user-profile-modal-backdrop"
      role="presentation"
      onMouseDown={
        event => {

          if (
            event.target ===
            event.currentTarget
          ) {

            onClose();
          }
        }
      }
    >

      <section
        className="user-profile-modal"
        role="dialog"
        aria-modal="true"
        aria-label={
          `${profile.name || "User"} profile`
        }
      >

        <header className="user-profile-modal-header">

          <div className="user-profile-modal-identity">

            <div
              className="profile-avatar"
              aria-hidden="true"
            >
              {
                profile.name
                  ?.trim()
                  ?.charAt(0)
                  ?.toUpperCase()
                ||
                "U"
              }
            </div>


            <div className="user-profile-modal-name">

              <div className="user-profile-name-row">

                <h2>
                  {
                    displayValue(
                      profile.name
                    )
                  }
                </h2>


                <span
                  className={
                    `priority ${priorityClass}`
                  }
                >
                  {priority}
                </span>

              </div>


              <p>
                {
                  displayValue(
                    profile.email
                  )
                }
              </p>


              <div className="user-profile-header-badges">

                <div className="user-profile-status-badges">

                  <span className="profile-role-badge">
                    {
                      displayRole(
                        profile.role
                      )
                    }
                  </span>

                  {profile.approvalStatus && (
                    <span className={`account-approval-badge ${profile.approvalStatus === "Approved" ? "approved" : "pending"}`}>
                      {profile.approvalStatus}
                    </span>
                  )}


                  {isTransferred && (
                    <span className="transferred-badge transferred-profile-badge">
                      Transferred
                    </span>
                  )}

                </div>


                <div className="user-profile-counselor-meta">

                  <span className="assigned-counselor-badge">
                    <strong>
                      Assigned Counselor:
                    </strong>
                    {" "}
                    {
                      assignedCounselorLabel
                    }
                  </span>


                  {assignedCounselorDepartment && (
                    <span className="assigned-counselor-department-badge">
                      <strong>
                        Counselor College / Office:
                      </strong>
                      {" "}
                      {assignedCounselorDepartment}
                    </span>
                  )}

                </div>


                {
                  currentUser.role ===
                    "counselor" &&
                  typeof onTransferUser ===
                    "function" && (

                    <div className="user-profile-transfer-action">

                      {canTransferFromProfile ? (
                        <>
                          <select
                            value={
                              profileTransferTargetId
                            }
                            onChange={
                              event =>
                                setProfileTransferTargetId(
                                  event.target.value
                                )
                            }
                          >
                            <option value="">
                              Choose receiving counselor
                            </option>

                            {availableTransferCounselors.map(
                              counselor => (
                                <option
                                  key={counselor.id}
                                  value={counselor.id}
                                >
                                  {counselor.name || "Guidance Counselor"}
                                  {counselor.department
                                    ? ` — ${counselor.department}`
                                    : ""}
                                </option>
                              )
                            )}
                          </select>

                          <button
                            type="button"
                            className="secondary-button user-profile-transfer-button"
                            disabled={
                              !profileTransferTargetId
                            }
                            onClick={
                              () => {
                                const targetCounselor =
                                  availableTransferCounselors.find(
                                    counselor =>
                                      counselor.id ===
                                        profileTransferTargetId
                                  );

                                if (targetCounselor) {
                                  onTransferUser(
                                    profile,
                                    counselingProfile,
                                    targetCounselor,
                                    transferableConsultation
                                  );
                                }
                              }
                            }
                          >
                            Transfer user to selected counselor
                          </button>

                          <small>
                            Transfer from the user profile. If the latest counseling session is Terminated, the terminated session stays read-only and is not used as the transfer source.
                          </small>
                        </>
                      ) : (
                        <small>
                          {
                            profileTransferPending
                              ? "A transfer request is already waiting for the selected counselor."
                              : currentCounselorTransferredUserBefore
                                ? "You already transferred this user before. You retain read-only access but cannot transfer the same user again."
                                : assignedCounselorId &&
                                  !isCurrentAssignedCounselor
                                  ? `This user is currently assigned to ${assignedCounselorLabel}. Only the current assigned counselor can transfer the user.`
                                  : notesLoading
                                    ? "Checking counselor assignment..."
                                    : "Only the assigned counselor, or the user's home-department counselor when no counselor is assigned yet, can initiate this transfer."
                          }
                        </small>
                      )}

                    </div>

                  )
                }

              </div>

            </div>

          </div>


          <button
            type="button"
            className="user-profile-close-button"
            onClick={onClose}
            aria-label="Close user profile"
            title="Close"
          >
            <X size={24} />
          </button>

        </header>


        <div className="user-profile-modal-body">
          {profileError && (
            <div className="error-box" role="alert">{profileError}</div>
          )}


          {isPreviousAssignedCounselor && (
            <div className="transfer-documentation-notice">
              <div className="transfer-documentation-notice-title">
                Documentation access
              </div>

              <div className="transfer-documentation-notice-text">
                This user has been transferred to another counselor. You retain
                read-only access to the profile, counseling history, assessment
                history for documentation. Private counselor notes remain accessible
                only to the currently assigned counselor.
              </div>
            </div>
          )}


          <section className="user-profile-modal-card profile-account-section">

            <h3>
              Account Information
            </h3>


            <div className="readonly-profile-grid">

              <div className="readonly-profile-item">
                <span>
                  Full Name
                </span>
                <strong>
                  {
                    displayValue(
                      profile.name
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item">
                <span>
                  Account Type
                </span>
                <strong>
                  {
                    displayRole(
                      profile.role
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item">
                <span>
                  College / Office
                </span>
                <strong>
                  {
                    displayValue(
                      profile.department
                    )
                  }
                </strong>
              </div>


              {profile.role ===
                "student" && (

                <div className="readonly-profile-item">
                  <span>
                    Program
                  </span>
                  <strong>
                    {
                      displayValue(
                        profile.program
                      )
                    }
                  </strong>
                </div>

              )}


              <div className="readonly-profile-item">
                <span>
                  {
                    profile.role ===
                    "student"
                      ? "Student Number"
                      : "Employee Number"
                  }
                </span>

                <strong>
                  {
                    displayValue(
                      profile.userNumber
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item">
                <span>
                  Phone Number
                </span>
                <strong>
                  {
                    displayValue(
                      privateProfile?.phoneNumber
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item full">
                <span>
                  Address
                </span>
                <strong>
                  {
                    displayValue(
                      privateProfile?.address
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item">
                <span>
                  Facebook Account
                </span>
                <strong>
                  {
                    displayValue(
                      privateProfile?.facebookAccount
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item">
                <span>
                  Contact Person
                </span>
                <strong>
                  {
                    displayValue(
                      privateProfile?.contactPersonName
                    )
                  }
                </strong>
              </div>


              <div className="readonly-profile-item">
                <span>
                  Contact Person Phone
                </span>
                <strong>
                  {
                    displayValue(
                      privateProfile?.contactPersonPhone
                    )
                  }
                </strong>
              </div>

            </div>


            <div className="profile-note">
              Profile information is view-only for counselors and Super Admin.
            </div>


            {privateProfileError && (

              <div className="profile-note">
                {
                  privateProfileError
                }
              </div>

            )}

          </section>


          <section className="user-profile-modal-card profile-schedule-section">

            <div className="user-profile-section-title">

              <div>

                <h3>
                  Counseling Schedule
                </h3>

                <p>
                  Shows online requests and linked walk-in appointments, including scheduled, rescheduled, and follow-up counseling.
                </p>

              </div>

              <Calendar
                size={24}
              />

            </div>


            {notesLoading ? <div className="user-profile-empty">Loading counseling schedule…</div> : profileError ? <div role="alert" className="user-profile-empty">Unable to load the counseling schedule. {profileError}</div> : upcomingSchedules.length === 0

              ? (

                <div className="user-profile-empty">
                  No counseling request schedule is available yet. Walk-in appointments appear after the student account is linked using a verified student number or institutional email.
                </div>

              )

              : (

                <div className="profile-schedule-list">

                  {upcomingSchedules.map(
                    row => (

                      <article
                        key={row.id}
                        className="profile-schedule-card"
                      >

                        <div>
                          <strong>
                            {
                              row.category ||
                              "Counseling"
                            }
                          </strong>

                          <small className="profile-schedule-type-label">
                            {
                              [
                                "Pending approval",
                                "For review"
                              ].includes(
                                row.status
                              )
                                ? "Requested schedule"
                                : row.source
                            }
                            {(row.sessionLabel || row.sessionNumber > 0) && ` · Session ${row.sessionLabel || row.sessionNumber}`}
                          </small>

                          <span>
                            {
                              formatDate(
                                row.date
                              )
                            }
                            {" · "}
                            {
                              row.time ||
                              "No time"
                            }

                            {row.mode && (
                              <>
                                {" · "}
                                {row.mode}
                              </>
                            )}
                          </span>
                        </div>


                        <span className="status">
                          {
                            row.status
                          }
                        </span>

                      </article>

                    )
                  )}

                </div>

              )
            }

          </section>


          {currentUser.role ===
            "counselor" && (

            <section className="user-profile-modal-card profile-assessment-history-section">

              <div className="user-profile-section-title">

                <div>

                  <h3>
                    Psychological Assessment History
                  </h3>

                  <p>
                    Counselor-only assessment history from newest to oldest.
                    Select View answers to review the user's saved item-level responses.
                  </p>

                </div>

                <FileText
                  size={24}
                />

              </div>


              {sortedAssessments.length ===
                0

                ? (

                  <div className="user-profile-empty">
                    No psychological assessment history.
                  </div>

                )

                : (

                  <div className="profile-history-list">

                    {sortedAssessments.map(
                      row => {

                        const results =
                          row.instrumentResults;


                        return (

                          <article
                            key={row.id}
                            className={
                              `profile-history-card assessment-profile-history-card assessment-priority-${String(
                                row.priority || "none"
                              )
                                .trim()
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, "-")}`
                            }
                          >

                            <div className="profile-history-card-top">

                              <strong>
                                {
                                  formatTimestamp(
                                    row.createdAt
                                  )
                                }
                              </strong>

                              <span className="status">
                                {
                                  row.status ||
                                  "For review"
                                }
                              </span>

                            </div>


                            <p className="profile-assessment-priority-row">

                              <span>
                                Monitoring Priority
                              </span>

                              <strong>
                                {
                                  row.priority ||
                                  "Not available"
                                }
                              </strong>

                            </p>


                            {results
                              ? (

                                <div className="profile-assessment-score-list">

                                  <span>
                                    WHO-5: {results?.who5?.percentageScore ?? "—"}/100
                                  </span>

                                  <span>
                                    PHQ-9: {results?.phq9?.totalScore ?? "—"}/27
                                  </span>

                                  <span>
                                    GAD-7: {results?.gad7?.totalScore ?? "—"}/21
                                  </span>

                                  {results?.dass21?.depression
                                    ? (
                                      <>
                                        <span>
                                          DASS-D: {results.dass21.depression.adjustedScore}/42
                                        </span>
                                        <span>
                                          DASS-A: {results.dass21.anxiety.adjustedScore}/42
                                        </span>
                                        <span>
                                          DASS-S: {results.dass21.stress.adjustedScore}/42
                                        </span>
                                      </>
                                    )
                                    : (
                                      <span>
                                        DASS-21: {results?.dass21?.totalScore ?? "—"}/63
                                      </span>
                                    )
                                  }

                                </div>

                              )

                              : (

                                <small>
                                  Legacy score: {row.score ?? "Not available"}
                                </small>

                              )
                            }


                            {row.counselorRemarks && (

                              <small className="profile-assessment-remark">

                                <b>
                                  Counselor remark
                                </b>

                                <span>
                                  {row.counselorRemarks}
                                </span>

                              </small>

                            )}


                            <div className="profile-assessment-history-actions">

                              <button
                                type="button"
                                className="secondary-button profile-assessment-answer-toggle"
                                onClick={
                                  () =>
                                    setSelectedAssessmentHistoryId(
                                      row.id
                                    )
                                }
                              >
                                View answers
                              </button>

                            </div>

                          </article>

                        );
                      }
                    )}

                  </div>

                )
              }

            </section>

          )}


          <section className="user-profile-modal-card profile-counseling-history-section">

            <div className="user-profile-section-title">

              <div>

                <h3>
                  Previous Counseling Sessions
                </h3>

                <p>
                  Completed counseling concerns are shown from most recent to oldest. Select a session to view its concern and saved counseling records.
                </p>

              </div>

              <Clock3
                size={24}
              />

            </div>


            {terminatedSessions.length === 0

              ? (

                <div className="user-profile-empty">
                  No previous completed counseling sessions yet.
                </div>

              )

              : (

                <>

                  <div className="profile-session-history-list">

                    {terminatedSessions.map(
                      (
                        row,
                        index
                      ) => {

                        const requestNumber = terminatedSessions.length - index;


                        return (

                          <button
                            type="button"
                            key={
                              row.id
                            }
                            className={
                              selectedHistorySessionId ===
                                row.id
                                ? "profile-session-history-button selected"
                                : "profile-session-history-button"
                            }
                            onClick={
                              () =>
                                setSelectedHistorySessionId(
                                  row.id
                                )
                            }
                          >
                            Session
                            {" "}
                            {requestNumber}
                          </button>

                        );
                      }
                    )}

                  </div>




                </>

              )
            }

          </section>




        </div>

      </section>


      {selectedHistorySession && (

        <div
          className="review-request-modal-backdrop"
          role="presentation"
          onMouseDown={
            event => {

              if (
                event.target ===
                event.currentTarget
              ) {
                setSelectedHistorySessionId(
                  ""
                );
              }
            }
          }
        >

          <section
            className="review-request-modal counseling-session-history-modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              `Counseling request ${selectedHistoryRequestNumber}`
            }
          >

            <header className="review-request-modal-header">

              <div>

                <p className="review-request-modal-eyebrow">
                  Previous Counseling Sessions
                </p>

                <div className="review-request-modal-title-row">

                  <h2>
                    Session {selectedHistoryRequestNumber}
                  </h2>

                  <span className="status">
                    {
                      selectedHistorySession.status ||
                      "Terminated"
                    }
                  </span>

                </div>

                <p className="review-request-modal-subtitle">
                  Private counseling documentation for
                  {" "}
                  {profile.name || "this user"}.
                  Private notes are visible only to authorized counselors; Super Admin may view session status and counselor remarks.
                </p>

              </div>


              <button
                type="button"
                className="review-request-close-button"
                onClick={
                  () =>
                    setSelectedHistorySessionId(
                      ""
                    )
                }
                aria-label="Close counseling session notes"
              >
                ×
              </button>

            </header>


            <div className="review-request-modal-body counseling-session-history-modal-body">

              <section className="review-request-modal-card counseling-session-history-summary">

                <h3>
                  Counseling Request Information
                </h3>


                <div className="referral-review-summary-grid">

                  <div className="review-request-detail-item">
                    <span>Session</span>
                    <strong>Session {selectedHistoryRequestNumber}</strong>
                  </div>

                  <div className="review-request-detail-item">
                    <span>Status</span>
                    <strong>
                      {
                        selectedHistorySession.status ||
                        "Terminated"
                      }
                    </strong>
                  </div>

                  <div className="review-request-detail-item">
                    <span>Date</span>
                    <strong>
                      {
                        formatDate(
                          selectedHistorySession.date
                        )
                      }
                    </strong>
                  </div>

                  <div className="review-request-detail-item">
                    <span>Time</span>
                    <strong>
                      {
                        selectedHistorySession.time ||
                        "Not provided"
                      }
                    </strong>
                  </div>

                  <div className="review-request-detail-item">
                    <span>Concern</span>
                    <strong>
                      {
                        selectedHistorySession.category ||
                        selectedHistorySession.concern ||
                        "Not provided"
                      }
                    </strong>
                  </div>

                  <div className="review-request-detail-item">
                    <span>Counselor</span>
                    <strong>
                      {
                        selectedHistorySession.assignedCounselorName ||
                        "Not provided"
                      }
                    </strong>
                  </div>

                </div>

              </section>


              <section className="review-request-modal-card" style={{gridColumn:"1 / -1"}}>
                <h3>Counseling Session History</h3>
                <p style={{color:"#667085",marginBottom:12}}>The initial meeting is Session {selectedHistoryRequestNumber}. Follow-ups are numbered {selectedHistoryRequestNumber}.1, {selectedHistoryRequestNumber}.2, and so on for this request only. Historical records are read-only.</p>
                {historySessionsLoading && <p>Loading sessions...</p>}
                {historySessionsError && <p role="alert" style={{color:"#b42318"}}>{historySessionsError}</p>}
                <div style={{display:"grid",gap:10}}>
                  <div style={{border:"1px solid #d8e2ef",borderRadius:12,padding:14}}>
                    <strong>Session {selectedHistoryRequestNumber} — Initial Counseling</strong>
                    <p>{formatDate(selectedHistorySession.date)} · {selectedHistorySession.time || "Time not provided"}</p>
                    <p>Status: {selectedHistorySession.status || "Not provided"}</p>
                    <p>Counselor remarks: {selectedHistorySession.counselorRemarks || "No remarks saved."}</p>
                    {isCurrentAssignedCounselor && selectedHistoryNote && (
                      <div className="mindtrack-history-notes-panel">
                        <h4>Session {selectedHistoryRequestNumber} — Private Counseling Notes</h4>
                        <div className="mindtrack-history-notes-grid">
                          {[
                            ["Case History", selectedHistoryNote.caseHistory],
                            ["Session Summary", selectedHistoryNote.counselingSessionSummary],
                            ["Counselor Observation", selectedHistoryNote.counselorObservation],
                            ["Recommendations", selectedHistoryNote.recommendedActions]
                          ].map(([label, value]) => (
                            <div className="mindtrack-history-note-field" key={label}>
                              <span>{label}</span>
                              <p>{value || "No notes saved."}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                  {[...historySessions].sort((a,b)=>Number(a.sessionNumber)-Number(b.sessionNumber)).map(session => (
                    <div key={session.id} style={{border:"1px solid #d8e2ef",borderRadius:12,padding:14}}>
                      <strong>Session {selectedHistoryRequestNumber}.{Math.max(1, Number(session.sessionNumber || 2) - 1)} — Follow-up Counseling</strong>
                      <p>{formatDate(session.scheduledDate || session.date)} · {session.scheduledTime || session.time || "Time not provided"}</p>
                      <p>Status: {session.status || "Not provided"}</p>
                      <p>Counselor remarks: {session.counselorRemarks || "No remarks saved."}</p>
                      {isCurrentAssignedCounselor && (
                        <button type="button" className="secondary-button" onClick={() => setSelectedHistoryFollowupId(old => old === session.id ? "" : session.id)}>
                          {selectedHistoryFollowupId === session.id ? "Hide session notes" : "View session notes"}
                        </button>
                      )}
                      {isCurrentAssignedCounselor && selectedHistoryFollowupId === session.id && (
                        <div className="mindtrack-history-notes-panel">
                          <h4>Private Counseling Notes</h4>
                          {historyFollowupNotesLoading && <p>Loading private notes...</p>}
                          {historyFollowupNotesError && <p role="alert" style={{color:"#b42318"}}>{historyFollowupNotesError}</p>}
                          {historyFollowupNotes && (
                            <div className="mindtrack-history-notes-grid">
                              {[
                                ["Case History", historyFollowupNotes.caseHistory],
                                ["Session Summary", historyFollowupNotes.sessionSummary],
                                ["Counselor Observation", historyFollowupNotes.observation],
                                ["Recommendations", historyFollowupNotes.recommendations]
                              ].map(([label,value]) => (
                                <div className="mindtrack-history-note-field" key={label}>
                                  <span>{label}</span>
                                  <p>{value || "No notes saved."}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </section>


            </div>

          </section>

        </div>

      )}


      {selectedAssessmentHistory && (

        <div
          className="review-request-modal-backdrop"
          role="presentation"
          onMouseDown={
            event => {

              if (
                event.target ===
                event.currentTarget
              ) {
                setSelectedAssessmentHistoryId(
                  ""
                );
              }
            }
          }
        >

          <section
            className="review-request-modal assessment-history-review-modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              `Review psychological assessment history for ${
                profile.name ||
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
                      profile.name ||
                      "User"
                    }
                  </h2>

                  <span
                    className={
                      `priority ${String(
                        selectedAssessmentHistory.priority ||
                        "none"
                      )
                        .trim()
                        .toLowerCase()}`
                    }
                  >
                    {
                      selectedAssessmentHistory.priority ||
                      "No priority"
                    }
                  </span>

                </div>

                <p className="review-request-modal-subtitle">
                  {sortedAssessments.length}
                  {" "}
                  assessment
                  {
                    sortedAssessments.length === 1
                      ? ""
                      : "s"
                  }
                  {" "}
                  recorded for this account. Select an assessment below to review its item-level answers and scoring details.
                </p>

              </div>

              <button
                type="button"
                className="review-request-close-button"
                onClick={
                  () =>
                    setSelectedAssessmentHistoryId(
                      ""
                    )
                }
                aria-label="Close psychological assessment review"
                title="Close"
              >
                ×
              </button>

            </header>


            <div className="review-request-modal-body assessment-history-review-body">

              <section className="review-request-modal-card assessment-user-history-card">

                <div className="assessment-history-heading">
                  <h3>
                    Assessment History
                  </h3>
                  <p>
                    Newest assessment first. Select a record to review its saved answers and scoring summary.
                  </p>
                </div>

                <div className="assessment-history-list">

                  {sortedAssessments.map(
                    assessmentRow => {

                      const assessmentResults =
                        assessmentRow.instrumentResults;

                      return (

                        <button
                          type="button"
                          key={assessmentRow.id}
                          className={
                            assessmentRow.id ===
                              selectedAssessmentHistory.id
                              ? "assessment-history-item active"
                              : "assessment-history-item"
                          }
                          onClick={
                            () =>
                              setSelectedAssessmentHistoryId(
                                assessmentRow.id
                              )
                          }
                        >

                          <div className="assessment-history-item-top">

                            <div>
                              <strong>
                                {
                                  formatTimestamp(
                                    assessmentRow.createdAt
                                  )
                                }
                              </strong>
                              <small>
                                {
                                  assessmentRow.status ||
                                  "For review"
                                }
                              </small>
                            </div>

                            <span
                              className={
                                `priority ${String(
                                  assessmentRow.priority ||
                                  "none"
                                )
                                  .trim()
                                  .toLowerCase()}`
                              }
                            >
                              {
                                assessmentRow.priority ||
                                "No priority"
                              }
                            </span>

                          </div>

                          {assessmentResults && (
                            <div className="assessment-history-score-list">
                              <span>
                                WHO-5: {assessmentResults?.who5?.percentageScore ?? "—"}/100
                              </span>
                              <span>
                                PHQ-9: {assessmentResults?.phq9?.totalScore ?? "—"}/27
                              </span>
                              <span>
                                GAD-7: {assessmentResults?.gad7?.totalScore ?? "—"}/21
                              </span>
                              {assessmentResults?.dass21?.depression && (
                                <>
                                  <span>
                                    DASS-D: {assessmentResults.dass21.depression.adjustedScore}/42
                                  </span>
                                  <span>
                                    DASS-A: {assessmentResults.dass21.anxiety.adjustedScore}/42
                                  </span>
                                  <span>
                                    DASS-S: {assessmentResults.dass21.stress.adjustedScore}/42
                                  </span>
                                </>
                              )}
                            </div>
                          )}

                          <span className="assessment-history-open-label">
                            {
                              assessmentRow.id ===
                                selectedAssessmentHistory.id
                                ? "Currently viewing"
                                : "View this assessment"
                            }
                          </span>

                        </button>

                      );
                    }
                  )}

                </div>

              </section>


              <section className="review-request-modal-card assessment-selected-detail-card">

                <div className="assessment-selected-detail-heading">
                  <h3>
                    Selected Assessment Details
                  </h3>
                  <p>
                    {
                      formatTimestamp(
                        selectedAssessmentHistory.createdAt
                      )
                    }
                  </p>
                </div>

                {selectedAssessmentHistory.instrumentResults
                  ? (
                    <>
                      <div className="assessment-review-score-grid">

                        <div className="review-request-detail-item">
                          <span>WHO-5</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.who5?.percentageScore ?? "—"}/100
                          </strong>
                          <small>
                            Raw: {selectedAssessmentHistory.instrumentResults?.who5?.rawScore ?? "—"}/25
                          </small>
                          <p>
                            {selectedAssessmentHistory.instrumentResults?.who5?.interpretation || ""}
                          </p>
                        </div>

                        <div className="review-request-detail-item">
                          <span>PHQ-9</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.phq9?.totalScore ?? "—"}/27
                          </strong>
                          <small>
                            {selectedAssessmentHistory.instrumentResults?.phq9?.severity || "Not available"} symptom range
                          </small>
                        </div>

                        <div className="review-request-detail-item">
                          <span>GAD-7</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.gad7?.totalScore ?? "—"}/21
                          </strong>
                          <small>
                            {selectedAssessmentHistory.instrumentResults?.gad7?.severity || "Not available"} symptom range
                          </small>
                        </div>

                        <div className="review-request-detail-item">
                          <span>DASS-21 Depression</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.dass21?.depression?.adjustedScore ?? "—"}/42
                          </strong>
                          <small>
                            Raw: {selectedAssessmentHistory.instrumentResults?.dass21?.depression?.rawScore ?? "—"}/21 · {selectedAssessmentHistory.instrumentResults?.dass21?.depression?.severity || "Not available"}
                          </small>
                        </div>

                        <div className="review-request-detail-item">
                          <span>DASS-21 Anxiety</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.dass21?.anxiety?.adjustedScore ?? "—"}/42
                          </strong>
                          <small>
                            Raw: {selectedAssessmentHistory.instrumentResults?.dass21?.anxiety?.rawScore ?? "—"}/21 · {selectedAssessmentHistory.instrumentResults?.dass21?.anxiety?.severity || "Not available"}
                          </small>
                        </div>

                        <div className="review-request-detail-item">
                          <span>DASS-21 Stress</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.dass21?.stress?.adjustedScore ?? "—"}/42
                          </strong>
                          <small>
                            Raw: {selectedAssessmentHistory.instrumentResults?.dass21?.stress?.rawScore ?? "—"}/21 · {selectedAssessmentHistory.instrumentResults?.dass21?.stress?.severity || "Not available"}
                          </small>
                        </div>

                      </div>

                      <div className="review-request-detail-grid">

                        <div className="review-request-detail-item">
                          <span>MindTrack Monitoring Priority</span>
                          <strong>
                            {selectedAssessmentHistory.priority || "Not available"}
                          </strong>
                        </div>

                        <div className="review-request-detail-item">
                          <span>PHQ-9 Functional Difficulty</span>
                          <strong>
                            {selectedAssessmentHistory.instrumentResults?.phq9?.difficulty || selectedAssessmentHistory.phq9Difficulty || "Not provided"}
                          </strong>
                        </div>

                        <div className="review-request-detail-item">
                          <span>College / Office</span>
                          <strong>
                            {selectedAssessmentHistory.department || profile.department || "Not provided"}
                          </strong>
                        </div>

                        <div className="review-request-detail-item">
                          <span>Program</span>
                          <strong>
                            {selectedAssessmentHistory.program || profile.program || "Not provided"}
                          </strong>
                        </div>

                        <div className="review-request-detail-item full">
                          <span>Monitoring Recommendation</span>
                          <strong className="review-request-details-text">
                            {selectedAssessmentHistory.recommendation || "No recommendation available."}
                          </strong>
                        </div>

                        {selectedAssessmentHistory.counselorRemarks && (
                          <div className="review-request-detail-item full">
                            <span>Counselor Remarks</span>
                            <strong className="review-request-details-text">
                              {selectedAssessmentHistory.counselorRemarks}
                            </strong>
                          </div>
                        )}

                      </div>
                    </>
                  )
                  : (
                    <div className="user-profile-empty">
                      This older assessment does not contain the complete scoring summary.
                    </div>
                  )
                }

              </section>


              <section className="review-request-modal-card assessment-answer-review-card">

                <div className="assessment-answer-review-heading">
                  <span className="assessment-answer-review-kicker">
                    Item-level responses
                  </span>
                  <h3>
                    Saved Assessment Answers
                  </h3>
                  <p>
                    Review the responses recorded for this selected assessment.
                  </p>
                </div>

                {!selectedAssessmentHistory.answers ||
                typeof selectedAssessmentHistory.answers !==
                  "object"
                  ? (
                    <div className="user-profile-empty">
                      This older assessment does not contain saved item-level answers.
                    </div>
                  )
                  : (
                    <div className="assessment-answer-review">
                      {
                        renderProfileAssessmentAnswerGroup(
                          "WHO-5 Well-Being Index",
                          who5Questions,
                          who5Choices,
                          selectedAssessmentHistory
                        )
                      }

                      {
                        renderProfileAssessmentAnswerGroup(
                          "PHQ-9",
                          phq9Questions,
                          phq9Choices,
                          selectedAssessmentHistory
                        )
                      }

                      <div className="profile-assessment-difficulty-row">
                        <span>
                          PHQ-9 Functional Difficulty
                        </span>
                        <strong>
                          {selectedAssessmentHistory.instrumentResults?.phq9?.difficulty || selectedAssessmentHistory.phq9Difficulty || "Not provided"}
                        </strong>
                      </div>

                      {
                        renderProfileAssessmentAnswerGroup(
                          "GAD-7",
                          gad7Questions,
                          gad7Choices,
                          selectedAssessmentHistory
                        )
                      }

                      {
                        renderProfileAssessmentAnswerGroup(
                          "DASS-21",
                          dass21Questions,
                          dass21Choices,
                          selectedAssessmentHistory
                        )
                      }
                    </div>
                  )
                }

              </section>

            </div>

          </section>

        </div>

      )}

    </div>

  );
}
