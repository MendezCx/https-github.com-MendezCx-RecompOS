package com.recompos.tracker.widget.core;

/** Ids that cross the JS/native boundary (food ids, template ids, action ids) must be short and boring. */
public final class IdRules {
    private IdRules() {}

    public static boolean isValid(String id) {
        if (id == null || id.length() < 1 || id.length() > 64) return false;
        for (int i = 0; i < id.length(); i++) {
            char c = id.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '.';
            if (!ok) return false;
        }
        return true;
    }
}
