# Wocult Intelligence v15.42

Completes the v15.41 setup invitation workflow and corrects the signed-in version label.

In Admin > User access, Send invitation is available for an existing active user who still needs an account. The Worker checks Firebase registration before showing the action and again before sending. If registration cannot be checked, other access controls remain available and no invitation is sent.

A setup link expires in seven days. Resending invalidates the previous link. Revoke invitation cancels the setup link while preserving access. Revoke access also invalidates the link. Completion requires the matching verified account and preserves the role, active status and original access date.

No data migration or rules deployment is required. To roll back the setup feature, restore the v15.40 interface and Worker together, preserving access records and audit history. Outstanding setup links will be unusable until setup support is restored.
