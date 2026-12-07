import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { saveRegistrationDraft, peekRegistrationDraft, clearRegistrationDraft } from "../../utils/registrationDraft";
import { PRIVACY_NOTICE_VERSION } from "../../utils/privacyConsent";
import { GENDER_IDENTITY_OPTIONS, validateGenderIdentity } from "../../utils/genderOptions.mjs";
import mindtrackEmblem from "../../assets/mindtrack-emblem.png";
import "../../registration-ux.css";
import { useAuth } from "../../context/AuthContext";
import { COLLEGE_OPTIONS, collegePrograms, canonicalCollegeName } from "../../config/collegeRoster";
import { fetchPsgcItems } from "../../services/registrationService";
import useRegistrationCounselors from "../../hooks/useRegistrationCounselors";
import {
  PH_MOBILE_FORMAT_ERROR,
  PH_MOBILE_INPUT_PATTERN,
  sanitizePhilippineMobileInput,
  normalizePhilippineMobile,
  areSamePhilippineMobileNumbers
} from "../../utils/philippineMobile";

// ======================================================
// REGISTER
// ======================================================

// ======================================================
// INSTITUTIONAL EMAIL POLICY
// ======================================================

// Confirm the exact PSU account domain with your ICT office.
// Add another domain here if PSU uses more than one institutional domain.
const INSTITUTIONAL_EMAIL_DOMAINS = [
  "psu.edu.ph"
];


function isInstitutionalEmail(email) {

  const cleanEmail =
    String(
      email || ""
    )
      .trim()
      .toLowerCase();


  const parts =
    cleanEmail.split("@");


  if (parts.length !== 2) {
    return false;
  }


  const domain =
    parts[1];


  return INSTITUTIONAL_EMAIL_DOMAINS.includes(
    domain
  );
}




export default function Register() {
  const {
    register,
    firebaseEnabled
  } = useAuth();

  const navigate = useNavigate();
  const restoredDraft = peekRegistrationDraft();

  const [form, setForm] = useState(() => restoredDraft?.form ?? {
    firstName: "",
    middleName: "",
    lastName: "",
    email: "",
    role: "",
    preferredCounselorId: "",
    department: "",
    program: "",
    userNumber: "",
    gender: "",
    genderSelfDescription: "",
    phoneNumber: "",

    regionCode: "",
    regionName: "",

    provinceCode: "",
    provinceName: "",

    municipalityCode: "",
    municipalityName: "",

    barangayCode: "",
    barangayName: "",

    streetName: "",

    facebookAccount: "",
    contactPersonName: "",
    contactPersonPhone: "",
    password: "",
    confirmPassword: ""
  });

  const [regions, setRegions] =
    useState(() => restoredDraft?.regions ?? []);

  const [provinces, setProvinces] =
    useState(() => restoredDraft?.provinces ?? []);

  const [
    municipalities,
    setMunicipalities
  ] = useState(() => restoredDraft?.municipalities ?? []);

  const [barangays, setBarangays] =
    useState(() => restoredDraft?.barangays ?? []);

  const [
    addressLoading,
    setAddressLoading
  ] = useState(false);

  const [
    addressError,
    setAddressError
  ] = useState("");

  const [error, setError] =
    useState("");

  const [loading, setLoading] =
    useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(() => Boolean(restoredDraft?.privacyAccepted));

  // The draft lives in memory only while the user reads the Privacy Notice.
  // Never write passwords or registration personal data to localStorage/sessionStorage.
  useEffect(() => { clearRegistrationDraft(); }, []);


  const counselorDirectoryRows =
    useRegistrationCounselors();


  const activeRegistrationCounselors =
    [...counselorDirectoryRows]
      .filter(
        counselor =>
          counselor.active ===
            true &&
          String(
            counselor.counselorId ||
            counselor.id ||
            ""
          ).trim() &&
          String(
            counselor.name ||
            ""
          ).trim() &&
          String(
            counselor.department ||
            ""
          ).trim()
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


  const selectedRegistrationCounselor =
    activeRegistrationCounselors.find(
      counselor =>
        String(
          counselor.counselorId ||
          counselor.id
        ) ===
        form.preferredCounselorId
    ) ||
    null;


  // Student accounts do not choose a counselor manually.
  // The selected college / office determines the counselor.
  const studentDepartmentCounselors =
    form.role === "student" &&
    form.department
      ? activeRegistrationCounselors.filter(
          counselor =>
            canonicalCollegeName(counselor.department).toLowerCase() ===
            canonicalCollegeName(form.department).toLowerCase()
        )
      : [];


  const studentAutoAssignedCounselor =
    studentDepartmentCounselors.length ===
      1
      ? studentDepartmentCounselors[0]
      : null;


  useEffect(() => {

    let active = true;


    async function loadRegions() {

      try {

        setAddressLoading(true);
        setAddressError("");


        const rows =
          await fetchPsgcItems(
            "/regions"
          );


        if (active) {

          setRegions(rows);

        }

      } catch (err) {

        console.error(
          "Unable to load regions:",
          err
        );


        if (active) {

          setAddressError(
            "Unable to load the Philippine address list. Please check your internet connection and refresh the page."
          );

        }

      } finally {

        if (active) {

          setAddressLoading(false);

        }
      }
    }


    loadRegions();


    return () => {

      active = false;

    };

  }, []);


  function change(e) {

    const {
      name,
      value
    } = e.target;


    const phoneFields = ["phoneNumber", "contactPersonPhone"];
    const nextValue = phoneFields.includes(name)
      ? sanitizePhilippineMobileInput(value)
      : value;


    setForm(current => {

      if (name === "role") {

        return {
          ...current,

          role:
            nextValue,

          // A student number must never carry over to an employee account.
          userNumber: "",

          preferredCounselorId:
            "",

          department:
            "",

          program:
            ""
        };
      }


      if (
        name ===
        "department"
      ) {

        return {
          ...current,

          department:
            nextValue,

          program:
            ""
        };
      }


      if (
        name ===
        "preferredCounselorId"
      ) {

        const selectedCounselor =
          activeRegistrationCounselors.find(
            counselor =>
              String(
                counselor.counselorId ||
                counselor.id
              ) ===
              nextValue
          );


        return {
          ...current,

          preferredCounselorId:
            nextValue,

          department:
            String(
              selectedCounselor?.department ||
              ""
            ).trim(),

          program:
            ""
        };
      }


      return {
        ...current,
        [name]: nextValue
      };
    });
  }

  async function changeRegion(e) {

    const regionCode =
      e.target.value;


    const selectedRegion =
      regions.find(
        item =>
          item.code ===
          regionCode
      );


    setForm(current => ({
      ...current,

      regionCode,

      regionName:
        selectedRegion?.name ||
        "",

      provinceCode: "",
      provinceName: "",

      municipalityCode: "",
      municipalityName: "",

      barangayCode: "",
      barangayName: ""
    }));


    setProvinces([]);
    setMunicipalities([]);
    setBarangays([]);


    if (!regionCode) {
      return;
    }


    try {

      setAddressLoading(true);
      setAddressError("");


      const regionProvinces =
        await fetchPsgcItems(
          `/regions/${encodeURIComponent(
            regionCode
          )}/provinces`
        );


      setProvinces(
        regionProvinces
      );


      // NCR has no province level.
      // Load its cities/municipalities directly.
      if (
        regionProvinces.length ===
        0
      ) {

        const regionPlaces =
          await fetchPsgcItems(
            `/regions/${encodeURIComponent(
              regionCode
            )}/cities-municipalities`
          );


        setMunicipalities(
          regionPlaces
        );


        setForm(current => ({
          ...current,

          provinceCode:
            "__NOT_APPLICABLE__",

          provinceName:
            "Not Applicable"
        }));
      }

    } catch (err) {

      console.error(
        "Unable to load provinces:",
        err
      );


      setAddressError(
        "Unable to load provinces for the selected region."
      );

    } finally {

      setAddressLoading(false);

    }
  }


  async function changeProvince(e) {

    const provinceCode =
      e.target.value;


    setMunicipalities([]);
    setBarangays([]);


    if (
      provinceCode ===
      "__REGION_DIRECT__"
    ) {

      setForm(current => ({
        ...current,

        provinceCode,

        provinceName:
          "Not Applicable",

        municipalityCode: "",
        municipalityName: "",

        barangayCode: "",
        barangayName: ""
      }));


      try {

        setAddressLoading(true);
        setAddressError("");


        const regionPlaces =
          await fetchPsgcItems(
            `/regions/${encodeURIComponent(
              form.regionCode
            )}/cities-municipalities`
          );


        setMunicipalities(
          regionPlaces
        );

      } catch (err) {

        console.error(
          "Unable to load cities and municipalities:",
          err
        );


        setAddressError(
          "Unable to load cities or municipalities for the selected region."
        );

      } finally {

        setAddressLoading(false);

      }


      return;
    }


    const selectedProvince =
      provinces.find(
        item =>
          item.code ===
          provinceCode
      );


    setForm(current => ({
      ...current,

      provinceCode,

      provinceName:
        selectedProvince?.name ||
        "",

      municipalityCode: "",
      municipalityName: "",

      barangayCode: "",
      barangayName: ""
    }));


    if (!provinceCode) {
      return;
    }


    try {

      setAddressLoading(true);
      setAddressError("");


      const places =
        await fetchPsgcItems(
          `/provinces/${encodeURIComponent(
            provinceCode
          )}/cities-municipalities`
        );


      setMunicipalities(
        places
      );

    } catch (err) {

      console.error(
        "Unable to load cities and municipalities:",
        err
      );


      setAddressError(
        "Unable to load cities or municipalities for the selected province."
      );

    } finally {

      setAddressLoading(false);

    }
  }


  async function changeMunicipality(e) {

    const municipalityCode =
      e.target.value;


    const selectedMunicipality =
      municipalities.find(
        item =>
          item.code ===
          municipalityCode
      );


    setForm(current => ({
      ...current,

      municipalityCode,

      municipalityName:
        selectedMunicipality?.name ||
        "",

      barangayCode: "",
      barangayName: ""
    }));


    setBarangays([]);


    if (!municipalityCode) {
      return;
    }


    try {

      setAddressLoading(true);
      setAddressError("");


      const rows =
        await fetchPsgcItems(
          `/cities-municipalities/${encodeURIComponent(
            municipalityCode
          )}/barangays`
        );


      setBarangays(rows);

    } catch (err) {

      console.error(
        "Unable to load barangays:",
        err
      );


      setAddressError(
        "Unable to load barangays for the selected city or municipality."
      );

    } finally {

      setAddressLoading(false);

    }
  }


  function changeBarangay(e) {

    const barangayCode =
      e.target.value;


    const selectedBarangay =
      barangays.find(
        item =>
          item.code ===
          barangayCode
      );


    setForm(current => ({
      ...current,

      barangayCode,

      barangayName:
        selectedBarangay?.name ||
        ""
    }));
  }


  async function submit(e) {
    e.preventDefault();
    if (loading) return;
    setError("");

    if (!form.firstName.trim()) {
      setError(
        "Please enter your first name."
      );
      return;
    }

    if (!form.lastName.trim()) {
      setError(
        "Please enter your last name."
      );
      return;
    }

    if (!form.email.trim()) {
      setError(
        "Please enter your PSU email address."
      );
      return;
    }

    if (
      !isInstitutionalEmail(
        form.email
      )
    ) {
      setError(
        "Please use an email address ending in @psu.edu.ph."
      );
      return;
    }

    if (!form.role) {
      setError(
        "Please select your account type."
      );
      return;
    }

    const choosesPreferredCounselor = false;


    let registrationDepartment =
      String(
        form.department ||
        ""
      ).trim();


    if (form.role === "counselor" && !registrationDepartment) {
      setError("Please select the college or office assigned to this counselor.");
      return;
    }

    let selectedCounselorId =
      "";

    let selectedCounselorName =
      "";

    let selectedCounselorDepartment =
      "";


    if (
      form.role ===
      "student"
    ) {

      if (
        !registrationDepartment
      ) {

        setError(
          "Please select your college or office."
        );

        return;
      }


      // The directory is a preview only. The API resolves assignments from
      // MySQL and independently enforces counselor integrity and approval.
      // A failed or still-loading preview must not prevent a valid signup.

      const matchingStudentCounselors =
        activeRegistrationCounselors.filter(
          counselor =>
            String(
              counselor.department ||
              ""
            )
              .trim()
              .toLowerCase() ===
            registrationDepartment
              .toLowerCase()
        );


      // A student may submit registration before the college's counselor is
      // activated. Approval remains pending; the server assigns an active,
      // verified counselor when the Super Admin approves the student.


      if (
        matchingStudentCounselors.length >
        1
      ) {

        setError(
          `More than one active Guidance Counselor is configured for ${registrationDepartment}. Please ask the Super Admin to keep only one active counselor for this college before registering.`
        );

        return;
      }


      const assignedStudentCounselor =
        matchingStudentCounselors[0] || null;

      if (assignedStudentCounselor) {
        selectedCounselorId = String(
          assignedStudentCounselor.counselorId || assignedStudentCounselor.id || ""
        ).trim();
        selectedCounselorName = String(assignedStudentCounselor.name || "").trim();
        selectedCounselorDepartment = String(
          assignedStudentCounselor.department || ""
        ).trim();
        if (!selectedCounselorId || !selectedCounselorName || !selectedCounselorDepartment) {
          setError("The counselor assigned to the selected college has an incomplete counselor-directory record.");
          return;
        }
      }

    }


    if (
      form.role === "student" &&
      !form.program
    ) {
      setError(
        "Please select your program."
      );
      return;
    }

    if (!form.userNumber.trim()) {
      setError(
        form.role === "student"
          ? "Please enter your student number."
          : "Please enter your employee number."
      );
      return;
    }

    try {
      validateGenderIdentity(form.gender, form.genderSelfDescription);
    } catch (error) {
      setError(error.message);
      return;
    }

    if (!form.phoneNumber.trim()) {
      setError(
        "Please enter your phone number."
      );
      return;
    }

    if (!normalizePhilippineMobile(form.phoneNumber)) {
      setError(PH_MOBILE_FORMAT_ERROR);
      return;
    }

    if (form.role === "student") {
      if (!form.contactPersonName.trim()) { setError("Please enter your contact person's name."); return; }
      if (!normalizePhilippineMobile(form.contactPersonPhone)) { setError(PH_MOBILE_FORMAT_ERROR); return; }
      if (areSamePhilippineMobileNumbers(form.phoneNumber, form.contactPersonPhone)) {
        setError("Your emergency contact number must be different from your personal phone number."); return;
      }
    }
    if (!form.regionCode) {
      setError(
        "Please select your region."
      );
      return;
    }

    if (!form.provinceCode) {
      setError(
        "Please select your province."
      );
      return;
    }

    if (!form.municipalityCode) {
      setError(
        "Please select your city or municipality."
      );
      return;
    }

    if (!form.barangayCode) {
      setError(
        "Please select your barangay."
      );
      return;
    }

    if (!form.streetName.trim()) {
      setError(
        "Please enter your street name, house number, or purok."
      );
      return;
    }

    if (!privacyAccepted) {
      setError("Please read and acknowledge the MindTrack Privacy Notice before registering.");
      return;
    }

    if (form.password.length < 8) {
      setError(
        "Password must contain at least 8 characters."
      );
      return;
    }

    if (
      form.password !==
      form.confirmPassword
    ) {
      setError(
        "Passwords do not match."
      );
      return;
    }


    const fullName =
      [
        form.firstName.trim(),
        form.middleName.trim(),
        form.lastName.trim()
      ]
        .filter(Boolean)
        .join(" ");


    const fullAddress =
      [
        form.streetName.trim(),

        form.barangayName
          ? `Barangay ${form.barangayName}`
          : "",

        form.municipalityName,

        form.provinceName ===
          "Not Applicable"
          ? ""
          : form.provinceName,

        form.regionName
      ]
        .filter(Boolean)
        .join(", ");


    try {
      setLoading(true);

      await register({
        name: fullName,
        email: form.email,
        password: form.password,
        role:
          form.role,

        department:
          registrationDepartment,

        program:
          form.role ===
            "student"
            ? form.program
            : "",

        assignedCounselorId:
          selectedCounselorId,

        assignedCounselorName:
          selectedCounselorName,

        assignedCounselorDepartment:
          selectedCounselorDepartment,

        userNumber:
          form.userNumber,
        gender: form.gender,
        genderSelfDescription: form.genderSelfDescription,
        phoneNumber: form.phoneNumber,
        address: fullAddress,
        facebookAccount:
          form.facebookAccount,
        contactPersonName:
          form.role === "student" ? form.contactPersonName : "",
        contactPersonPhone:
          form.role === "student" ? form.contactPersonPhone : "",
        privacyConsent: { accepted: privacyAccepted, version: PRIVACY_NOTICE_VERSION }
      });

      clearRegistrationDraft();
      navigate("/login", { replace: true, state: { registrationNotice: "submitted" } });

    } catch (err) {
      console.error(
        "Registration error:",
        err
      );

      if (err.code === "mail/verification-delivery-failed") {
        // The server committed the account before attempting email delivery.
        // Do not ask the user to register again; offer authenticated resend.
        clearRegistrationDraft();
        navigate("/login", { replace: true, state: { registrationNotice: "delivery-failed" } });
      } else if (err.status === 429 || err.code === "auth/too-many-requests") {
        setError(err.code === "auth/too-many-requests" ? err.message : "Too many registration attempts. Please wait before trying again. Your form has been kept.");
      } else if (
        err.code ===
        "auth/email-already-in-use"
      ) {
        setError(
          "Email already exists. This PSU email already has a MindTrack account. Go to Login to sign in, resend verification, or reset your password."
        );

      } else if (
        err.code ===
        "auth/invalid-email"
      ) {
        setError(
          "Please enter a valid email address."
        );

      } else if (
        err.code ===
        "auth/weak-password"
      ) {
        setError(
          "Please use a stronger password."
        );

      } else if (
        String(err?.message || "")
          .toLowerCase()
          .includes("database error saving new user")
      ) {
        setError(
          "MindTrack could not finish creating the profile. Check your MySQL API logs."
        );

      } else {
        setError(
          err.message ||
          "Unable to create your account."
        );
      }

    } finally {
      setLoading(false);
    }
  }


  if (!firebaseEnabled) {
    return (
      <div className="auth-page">

        <div className="auth-card">

          <img
            src={mindtrackEmblem}
            alt="MindTrack logo"
            className="auth-logo-image"
          />

          <h1>
            Registration
          </h1>

          <div className="error-box">
            MindTrack MySQL API must be running before registration can be used.
          </div>

          <button
            className="primary-button"
            type="button"
            onClick={
              () =>
                navigate("/login")
            }
          >
            Back to Login
          </button>

        </div>

      </div>
    );
  }


  return (
    <main className="auth-page mindtrack-registration">
      <div className="mt-reg-shell">
        <div className="auth-card register-card mt-reg-form-panel">
          <header className="mt-reg-form-header">
            <div className="mt-reg-header-brand">
              <img src={mindtrackEmblem} alt="MindTrack logo" />
              <span>
                <strong>MindTrack</strong>
                <small>PSU Lingayen Guidance Services</small>
              </span>
            </div>
            <h1>Create your account</h1>
            <p>Complete the form using your official PSU email address. Fields marked <span className="required-asterisk">*</span> are required.</p>
            <p className="mt-reg-verification-note">
              <strong>Email verification required</strong>
              <span>Check your PSU email and verify your account before signing in.</span>
            </p>
          </header>

          <form
          onSubmit={submit}
          autoComplete="on"
        >



          <section className="registration-section mt-reg-section" id="mt-reg-account">
            <div className="mt-reg-section-head">
              <div>
                <h2>Account details</h2>
                <p>Start with your name, official PSU email, and account type.</p>
              </div>
            </div>


            <div className="registration-grid">

              <label>
                First Name
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="text"
                  name="firstName"
                  autoComplete="given-name"
                  value={form.firstName}
                  onChange={change}
                  placeholder="Enter first name"
                  required
                />
              </label>


              <label>
                Middle Name
                {" "}

                <span className="optional-text">
                  (Optional)
                </span>

                <input
                  type="text"
                  name="middleName"
                  autoComplete="additional-name"
                  value={form.middleName}
                  onChange={change}
                  placeholder="Enter middle name"
                />
              </label>


              <label>
                Last Name
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="text"
                  name="lastName"
                  autoComplete="family-name"
                  value={form.lastName}
                  onChange={change}
                  placeholder="Enter last name"
                  required
                />
              </label>


              <label>
                Email
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={change}
                  placeholder="email@psu.edu.ph"
                  autoComplete="email"
                  required
                />
                <span className="mt-reg-field-help">Example: yourname@psu.edu.ph</span>

              </label>


              <label>
                Account Type
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <select
                  name="role"
                  value={form.role}
                  onChange={change}
                  required
                >

                  <option
                    value=""
                    disabled
                  >
                    Select account type
                  </option>

                  <option value="student">
                    Student
                  </option>

                  <option value="teaching">
                    Teaching
                  </option>

                  <option value="non_teaching">
                    Non-teaching
                  </option>

                  <option value="counselor">
                    Counselor
                  </option>

                </select>
              </label>


              {form.role === "student" && (

                <label>
                  College / Office
                  <span
                    className="required-asterisk"
                    aria-hidden="true"
                  >
                    *
                  </span>

                  <select
                    name="department"
                    value={
                      form.department
                    }
                    onChange={
                      change
                    }
                    required
                  >

                    <option
                      value=""
                      disabled
                    >
                      Select college / office
                    </option>

                    {
                      COLLEGE_OPTIONS.map(
                        college => (

                          <option
                            key={
                              college
                            }
                            value={
                              college
                            }
                          >
                            {college}
                          </option>

                        )
                      )
                    }

                  </select>


                  {
                    form.department &&
                    (

                      <span
                        className={
                          `student-auto-counselor-note ${
                            counselorDirectoryRows.error ||
                            (
                              !counselorDirectoryRows.loading &&
                              studentDepartmentCounselors.length !==
                                1
                            )
                              ? "warning"
                              : ""
                          }`
                        }
                      >
                        {
                          counselorDirectoryRows.loading
                            ? "Checking the Guidance Counselor assignment. You may continue registering."
                            : counselorDirectoryRows.error
                              ? "Counselor preview unavailable. You may submit; the server will check the assignment."
                              : studentAutoAssignedCounselor
                                ? (
                                    <>
                                      Assigned Guidance Counselor:
                                      {" "}
                                      <strong>
                                        {
                                          studentAutoAssignedCounselor.name
                                        }
                                      </strong>
                                    </>
                                  )
                                : studentDepartmentCounselors.length >
                                    1
                                  ? "Multiple active counselors are configured for this college. Please contact the Super Admin."
                                  : "No active Guidance Counselor yet. You may register, but Super Admin approval must wait until a verified Guidance Counselor is assigned to this college."
                        }
                      </span>

                    )
                  }

                </label>

              )}


              {form.role === "counselor" && (
                <label>
                  Assigned College / Office <span className="required-asterisk" aria-hidden="true">*</span>
                  <select name="department" value={form.department} onChange={change} required>
                    <option value="" disabled>Select assigned college / office</option>
                    {COLLEGE_OPTIONS.map(college => <option key={college} value={college}>{college}</option>)}
                  </select>
                  <span className="mt-reg-field-help">Counselor access remains pending until Super Admin approval.</span>
                </label>
              )}

              {form.role === "student" && (

                <label>
                  Program
                  <span
                    className="required-asterisk"
                    aria-hidden="true"
                  >
                    *
                  </span>

                  <select
                    name="program"
                    value={form.program}
                    onChange={change}
                    disabled={!form.department}
                    required
                  >

                    <option
                      value=""
                      disabled
                    >
                      {
                        form.department
                          ? "Select program"
                          : "Select college first"
                      }
                    </option>


                    {collegePrograms(
                      form.department
                    ).map(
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

              )}


              {form.role && (
                <label>
                  {form.role === "student" ? "Student Number" : "Employee Number"}
                  <span className="required-asterisk" aria-hidden="true">*</span>
                  <input
                    type="text"
                    name="userNumber"
                    value={form.userNumber}
                    onChange={change}
                    required
                  />
                </label>
              )}

            </div>

          </section>


          <section className="registration-section mt-reg-section" id="mt-reg-personal">
            <div className="mt-reg-section-head">
              <div>
                <h2>Personal details</h2>
                <p>Add your contact information and complete your home address.</p>
              </div>
            </div>


            <div className="registration-grid">

              <label>
                Gender identity (optional)
                <select name="gender" value={form.gender}
                  onChange={event => setForm(previous => ({ ...previous,
                    gender: event.target.value, genderSelfDescription: "" }))}>
                  <option value="">Prefer not to answer</option>
                  {GENDER_IDENTITY_OPTIONS.map(option => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                <small>Optional; choose how you identify.</small>
              </label>


              <label>
                Phone Number
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="tel"
                  name="phoneNumber"
                  value={form.phoneNumber}
                  onChange={change}
                  inputMode="tel"
                  pattern={PH_MOBILE_INPUT_PATTERN}
                  minLength={11}
                  maxLength={13}
                  title="Use 09XXXXXXXXX or +639XXXXXXXXX."
                  placeholder="Example: 09123456789"
                  autoComplete="tel"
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
                  value={form.facebookAccount}
                  onChange={change}
                  placeholder="Facebook name or profile link"
                />
              </label>

            </div>


            <h3 className="registration-subheading">Home address</h3>
            <p className="mt-reg-field-help">Start with your region, then select your province, city or municipality, and barangay in order.</p>


            {addressError && (
              <div className="error-box">
                {addressError}
              </div>
            )}


            <div className="registration-grid">

              <label>
                Region
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <select
                  value={form.regionCode}
                  onChange={changeRegion}
                  disabled={
                    addressLoading &&
                    regions.length === 0
                  }
                  required
                >

                  <option value="">
                    {addressLoading &&
                    regions.length === 0
                      ? "Loading regions..."
                      : "Select region"}
                  </option>


                  {regions.map(
                    item => (

                      <option
                        key={item.code}
                        value={item.code}
                      >
                        {item.name}
                      </option>

                    )
                  )}

                </select>
              </label>


              <label>
                Province
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <select
                  value={form.provinceCode}
                  onChange={changeProvince}
                  disabled={
                    !form.regionCode ||
                    (
                      provinces.length === 0 &&
                      form.provinceCode ===
                        "__NOT_APPLICABLE__"
                    )
                  }
                  required
                >

                  {form.provinceCode ===
                    "__NOT_APPLICABLE__"
                    ? (
                      <option
                        value="__NOT_APPLICABLE__"
                      >
                        Not Applicable
                      </option>
                    )
                    : (
                      <>
                        <option value="">
                          Select province
                        </option>


                        {provinces.map(
                          item => (

                            <option
                              key={item.code}
                              value={item.code}
                            >
                              {item.name}
                            </option>

                          )
                        )}


                        {provinces.length > 0 && (
                          <option
                            value="__REGION_DIRECT__"
                          >
                            Independent City / No Province
                          </option>
                        )}

                      </>
                    )
                  }

                </select>
              </label>


              <label>
                City / Municipality
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <select
                  value={
                    form.municipalityCode
                  }
                  onChange={
                    changeMunicipality
                  }
                  disabled={
                    !form.provinceCode ||
                    municipalities.length ===
                      0
                  }
                  required
                >

                  <option value="">
                    {addressLoading &&
                    form.provinceCode &&
                    municipalities.length === 0
                      ? "Loading cities / municipalities..."
                      : "Select city / municipality"}
                  </option>


                  {municipalities.map(
                    item => (

                      <option
                        key={item.code}
                        value={item.code}
                      >
                        {item.name}
                      </option>

                    )
                  )}

                </select>
              </label>


              <label>
                Barangay
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <select
                  value={form.barangayCode}
                  onChange={changeBarangay}
                  disabled={
                    !form.municipalityCode ||
                    barangays.length === 0
                  }
                  required
                >

                  <option value="">
                    {addressLoading &&
                    form.municipalityCode &&
                    barangays.length === 0
                      ? "Loading barangays..."
                      : "Select barangay"}
                  </option>


                  {barangays.map(
                    item => (

                      <option
                        key={item.code}
                        value={item.code}
                      >
                        {item.name}
                      </option>

                    )
                  )}

                </select>
              </label>


              <label className="full-width-field">
                House No. / Street / Purok
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="text"
                  name="streetName"
                  value={form.streetName}
                  onChange={change}
                  placeholder="Example: Purok 2, Rizal St."
                  required
                />
              </label>

            </div>


            <div className="profile-note">

              Your address:
              {" "}

              <strong>
                {
                  [
                    form.streetName.trim(),

                    form.barangayName
                      ? `Barangay ${form.barangayName}`
                      : "",

                    form.municipalityName,

                    form.provinceName ===
                      "Not Applicable"
                      ? ""
                      : form.provinceName,

                    form.regionName
                  ]
                    .filter(Boolean)
                    .join(", ") ||
                  "Complete the address fields above."
                }
              </strong>

            </div>

          </section>


          {form.role === "student" && (
          <section className="registration-section mt-reg-section" id="mt-reg-emergency">
            <div className="mt-reg-section-head">
              <div>
                <h2>Emergency contact</h2>
                <p>Provide someone we can contact when necessary.</p>
              </div>
            </div>


            <div className="registration-grid">

              <label>
                Contact Person Name
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="text"
                  name="contactPersonName"
                  autoComplete="off"
                  value={form.contactPersonName}
                  onChange={change}
                  placeholder="Enter contact person's full name"
                  required
                />
              </label>


              <label>
                Contact Person Phone Number
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="tel"
                  name="contactPersonPhone"
                  value={form.contactPersonPhone}
                  onChange={change}
                  inputMode="tel"
                  pattern={PH_MOBILE_INPUT_PATTERN}
                  minLength={11}
                  maxLength={13}
                  title="Use 09XXXXXXXXX or +639XXXXXXXXX."
                  placeholder="Example: 09123456789"
                  required
                />
                {areSamePhilippineMobileNumbers(form.phoneNumber, form.contactPersonPhone) && (
                  <span role="alert" style={{ color: "#b91c1c", fontSize: "0.82rem" }}>
                    Your emergency contact number must be different from your personal phone number.
                  </span>
                )}
              </label>

            </div>

          </section>


          )}
          <section className="registration-section mt-reg-section" id="mt-reg-security">
            <div className="mt-reg-section-head">
              <div>
                <h2>Create a password</h2>
                <p>Choose a password to protect your account.</p>
              </div>
            </div>


            <div className="registration-grid">

              <label>
                Password
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="password"
                  name="password"
                  value={form.password}
                  onChange={change}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <span className="mt-reg-field-help">At least 8 characters. Use a unique password.</span>
              </label>


              <label>
                Confirm Password
                <span
                  className="required-asterisk"
                  aria-hidden="true"
                >
                  *
                </span>

                <input
                  type="password"
                  name="confirmPassword"
                  value={form.confirmPassword}
                  onChange={change}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>

            </div>

          </section>


          <section className="registration-section registration-privacy-consent mt-reg-section" id="mt-reg-privacy">
            <div className="mt-reg-section-head">
              <div>
                <h2>Privacy and consent</h2>
                <p>Understand how MindTrack uses your information before creating an account.</p>
              </div>
            </div>
            <p>
              MindTrack processes account details, contact information, and referral or counseling
              information only for authorized university guidance services. Read the full
              <Link to="/privacy-notice" onClick={() => saveRegistrationDraft({
                form, privacyAccepted, regions, provinces, municipalities, barangays
              })}> Privacy Notice</Link>
              {" "}before creating your account.
            </p>
            <label className="registration-privacy-check">
              <input type="checkbox" checked={privacyAccepted} required
                onChange={event => setPrivacyAccepted(event.target.checked)} />
              <span>I have read and understood the MindTrack Privacy Notice 
                and consent to the processing of my registration information for account creation,
                identity verification, and services applicable to my account.</span>
            </label>
           
          </section>

          {error && (
            <div className="error-box" role="alert">
              {error}
            </div>
          )}

          <div className="registration-approval-note" role="note">
            <strong>Account approval required.</strong>
            After you verify your PSU email, your registration will show as <b>Pending approval</b> until a Super Admin approves the account type you selected.
          </div>


          <button
            className="primary-button"
            disabled={
              loading ||
              addressLoading
            }
          >

            {loading
              ? "Creating Account..."
              : "Create My Account"}

          </button>

        </form>


        <div className="auth-switch">

          <span>
            Already have an account?
          </span>

          <button
            type="button"
            className="register-link"
            onClick={
              () =>
                { clearRegistrationDraft(); navigate("/login"); }
            }
          >
            Login
          </button>

        </div>
      </div>
      </div>
    </main>
  );
}
