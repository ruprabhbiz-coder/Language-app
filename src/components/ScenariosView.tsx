import { useState } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { SCENARIOS } from "../data/languages";
import type { CefrLevel, ScenarioDefinition } from "../types";
import { ScenarioImage } from "./ScenarioImage";

interface ScenariosViewProps {
  activeScenarioId: string;
  onSelectScenario: (scenario: ScenarioDefinition) => void;
}

const CATEGORIES = ["All", "Daily life", "Shopping", "Travel", "Social", "Professional", "Open practice"];

export function ScenariosView({
  activeScenarioId,
  onSelectScenario,
}: ScenariosViewProps) {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [showCustomForm, setShowCustomForm] = useState(false);

  const [customTitle, setCustomTitle] = useState("");
  const [customRole, setCustomRole] = useState("");
  const [customContext, setCustomContext] = useState("");
  const [customLevel, setCustomLevel] = useState<CefrLevel>("B1");

  const filtered =
    selectedCategory === "All"
      ? SCENARIOS
      : SCENARIOS.filter((s) => s.category === selectedCategory);

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() || !customContext.trim()) return;

    const customScenario: ScenarioDefinition = {
      id: `custom_${Date.now()}`,
      title: customTitle.trim(),
      category: "Custom",
      partnerRole: customRole.trim() || "a friendly native speaker in this situation",
      recommendedLevel: customLevel,
      estimatedMinutes: 8,
      context: customContext.trim(),
      goals: [
        "Explain what you need clearly",
        "Ask at least two follow-up questions",
        "Close the conversation politely",
      ],
      voiceName: "Zephyr",
      accentLabel: "Custom scenario",
    };

    onSelectScenario(customScenario);
  };

  return (
    <div className="max-w-[1360px] mx-auto px-5 sm:px-8 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500 mb-1.5">
            Real-life roleplays · 6 curated settings
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold text-slate-900 tracking-tight text-balance">
            Choose a conversation setting
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowCustomForm((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>{showCustomForm ? "Close custom builder" : "Create custom scenario"}</span>
        </button>
      </div>

      {/* Custom Scenario Builder */}
      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          className="mt-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-editorial text-xl font-semibold text-slate-900">
            Design your own practice situation
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="custom-title"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Scenario title
              </label>
              <input
                id="custom-title"
                type="text"
                required
                maxLength={100}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Visiting a neighborhood pharmacy"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="custom-role"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                AI partner role
              </label>
              <input
                id="custom-role"
                type="text"
                maxLength={120}
                value={customRole}
                onChange={(e) => setCustomRole(e.target.value)}
                placeholder="A helpful local pharmacist"
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="custom-level"
                className="block text-xs font-medium text-slate-600 mb-1.5"
              >
                Recommended level
              </label>
              <select
                id="custom-level"
                value={customLevel}
                onChange={(e) => setCustomLevel(e.target.value as CefrLevel)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
              >
                <option value="A1">A1 Beginner</option>
                <option value="A2">A2 Elementary</option>
                <option value="B1">B1 Intermediate</option>
                <option value="B2">B2 Upper-Intermediate</option>
                <option value="C1">C1 Advanced</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-context"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Situation brief
            </label>
            <textarea
              id="custom-context"
              required
              rows={2}
              maxLength={360}
              value={customContext}
              onChange={(e) => setCustomContext(e.target.value)}
              placeholder="Describe where you are and what you want to accomplish during the conversation."
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
            >
              Open in studio
            </button>
          </div>
        </form>
      )}

      {/* Category Filter Bar */}
      <div className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-2">
        {CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setSelectedCategory(category)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              selectedCategory === category
                ? "bg-slate-900 text-white"
                : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
            }`}
          >
            {category}
          </button>
        ))}
      </div>

      {/* Scenarios Grid */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((scenario) => {
          const isSelected = scenario.id === activeScenarioId;
          return (
            <article
              key={scenario.id}
              className={`bg-white border rounded-xl overflow-hidden flex flex-col transition-colors ${
                isSelected ? "border-blue-600" : "border-slate-200 hover:border-slate-300"
              }`}
            >
              <ScenarioImage
                src={scenario.imageUrl}
                alt={scenario.imageAlt}
                title={scenario.title}
                category={scenario.category}
                accentLabel={scenario.accentLabel}
              />

              <div className="p-5 flex-1 flex flex-col">
                <p className="text-xs text-slate-500 mb-1.5">
                  <span>{scenario.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span>Level {scenario.recommendedLevel}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{scenario.estimatedMinutes} min</span>
                </p>

                <h2 className="font-editorial text-xl font-semibold text-slate-900 mb-2">
                  {scenario.title}
                </h2>

                <p className="text-sm text-slate-600 leading-relaxed mb-5 flex-1">
                  {scenario.context}
                </p>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    {scenario.goals.length} speaking goals
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectScenario(scenario)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? "bg-blue-50 text-blue-800 hover:bg-blue-100"
                        : "bg-slate-900 text-white hover:bg-slate-800"
                    }`}
                  >
                    <span>{isSelected ? "Continue in studio" : "Practice scenario"}</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
