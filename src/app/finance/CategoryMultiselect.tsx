"use client";

import { useEffect, useRef } from "react";
import { useLocale } from "@/components/localization/LocaleProvider";

/** A dropdown of category checkboxes with an "All" toggle. */
export function CategoryMultiselect({
  label,
  categories,
  selectedIds,
  onChange,
}: {
  label: string;
  categories: Array<{ id: string; name: { en: string; sv: string } }>;
  selectedIds: string[];
  onChange: (categoryIds: string[]) => void;
}) {
  const { t, locale } = useLocale();
  const menuRef = useRef<HTMLDetailsElement>(null);
  const allSelected =
    categories.length > 0 &&
    categories.every((category) => selectedIds.includes(category.id));
  const selectedCount = categories.filter((category) =>
    selectedIds.includes(category.id),
  ).length;

  useEffect(() => {
    function closeMenu(event: PointerEvent) {
      const menu = menuRef.current;
      if (
        menu?.open &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      ) {
        menu.open = false;
      }
    }

    function closeMenuWithEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && menuRef.current?.open) {
        menuRef.current.open = false;
        menuRef.current.querySelector("summary")?.focus();
      }
    }

    document.addEventListener("pointerdown", closeMenu);
    document.addEventListener("keydown", closeMenuWithEscape);
    return () => {
      document.removeEventListener("pointerdown", closeMenu);
      document.removeEventListener("keydown", closeMenuWithEscape);
    };
  }, []);

  return (
    <div className="category-multiselect-field">
      <span>{label}</span>
      <details ref={menuRef} className="category-multiselect">
        <summary className="field">
          {allSelected
            ? t("allCategories")
            : selectedCount === 0
              ? t("noCategoriesSelected")
              : `${selectedCount} ${t("categoriesSelected")}`}
        </summary>
        <div className="category-multiselect-options">
          <label>
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? categories.map((category) => category.id)
                    : [],
                )
              }
            />
            {t("allCategories")}
          </label>
          {categories.map((category) => (
            <label key={category.id}>
              <input
                type="checkbox"
                checked={selectedIds.includes(category.id)}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...selectedIds, category.id]
                      : selectedIds.filter((id) => id !== category.id),
                  )
                }
              />
              {category.name[locale === "sv-SE" ? "sv" : "en"]}
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}
