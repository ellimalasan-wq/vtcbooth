(function (root) {
  function solutionType(lead) {
    return lead?.solution_type === "consumables" ? "consumables" : "equipment";
  }

  function lineItems(lead) {
    if (solutionType(lead) === "consumables") {
      return (Array.isArray(lead.consumables) ? lead.consumables : []).map(item => ({
        ...item,
        solution_type: "consumables",
      }));
    }

    const equipment = Array.isArray(lead.equipment) ? lead.equipment : [];
    if (equipment.length) {
      return equipment.map(item => ({ ...item, solution_type: "equipment" }));
    }
    return [{
      line_number: 1,
      category_name: lead.category,
      product_name: lead.product,
      model_name: lead.model_name_snapshot,
      model_price_cents: lead.model_price_cents_snapshot,
      unit_price_cents: lead.model_price_cents_snapshot,
      quantity: null,
      subtotal_cents: null,
      solution_type: "equipment",
      legacy: true,
    }];
  }

  function exportRows(leads) {
    return leads.flatMap(lead => lineItems(lead).map(item => {
      const equipment = solutionType(lead) === "equipment";
      return {
        "Lead ID": lead.id,
        "Captured": new Date(lead.ts).toLocaleString(),
        "Name": lead.name,
        "Facility": lead.facility || "",
        "Mobile": lead.mobile,
        "Email": lead.email || "",
        "Age": lead.age ?? "",
        "Designation / Position": lead.designation || "",
        "Department": lead.department || "",
        "Healthcare Institution Type": lead.hospital_type || "",
        "Other Institution Type": lead.hospital_type_other || "",
        "Existing VTC Client": lead.existing_client || "",
        "Acquired Brands / Products": Array.isArray(lead.acquired_brands)
          ? lead.acquired_brands.join(" | ") : "",
        "Other Acquired Brands / Products": lead.brands_other || "",
        "Partnership Duration": lead.partnership_duration || "",
        "Solution Type": equipment ? "Equipment" : "Consumables",
        "Category": item.category_name || lead.category,
        "Product": item.product_name || lead.product,
        "Product Model": equipment ? (item.model_name || "") : "",
        "Model Price Snapshot (PHP)": equipment && item.model_price_cents != null
          ? item.model_price_cents / 100 : "",
        "Quantity": item.quantity ?? "",
        "Price Per Unit (PHP)": equipment && item.unit_price_cents != null
          ? item.unit_price_cents / 100 : "",
        "Equipment Subtotal (PHP)": equipment && item.subtotal_cents != null
          ? item.subtotal_cents / 100 : "",
        "Total Project (PHP)": equipment && lead.total_project_cents != null
          ? lead.total_project_cents / 100 : "",
        "Project Timeline": equipment ? (lead.project_timeline || "") : "",
        "For RFQ": lead.for_rfq ? "Yes" : "No",
        "For PRF": lead.for_prf ? "Yes" : "No",
        "Remarks": lead.remarks || lead.notes || "",
        "Inquiry Preferences": Array.isArray(lead.inquiry_preferences)
          ? lead.inquiry_preferences.join(" | ") : "",
        "Other Inquiry Preference": lead.inquiry_other || "",
        "Preferred Communication Method": lead.preferred_communication_method || "",
        "Customer Satisfaction": lead.customer_satisfaction || "",
        "Customer Feedback": lead.customer_feedback || "",
        "Privacy Consent": lead.privacy_consent ? "Agreed"
          : lead.privacy_consent_at ? "Not agreed" : "Not recorded",
        "Consent Timestamp": lead.privacy_consent_at || "",
        "Consent Text Version": lead.privacy_consent_text_version || "",
        "Consent Statement": lead.privacy_consent_history?.at(-1)?.consent_text_snapshot || "",
        "Consent History": Array.isArray(lead.privacy_consent_history)
          ? lead.privacy_consent_history.map(consent =>
            `${consent.consent_status ? "Agreed" : "Not agreed"} @ ${consent.consented_at} (${consent.consent_text_version})`
          ).join(" | ") : "",
        "Priority": lead.priority || "",
        "Event / Source": lead.event || lead.source || "",
      };
    }));
  }

  const api = Object.freeze({ solutionType, lineItems, exportRows });
  root.VTCBoothLeads = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
