
import pandas as pd
import joblib

from sklearn.model_selection import train_test_split
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import classification_report, roc_auc_score

# 1. Load dataset
df = pd.read_csv("data/bank-full.csv", sep=";")

# 2. Select input features and target
X = df.drop(columns=["y", "duration"])
y = df["y"].map({"no": 0, "yes": 1})

# 3. Identify text and numeric columns
categorical_cols = X.select_dtypes(include="object").columns.tolist()
numeric_cols = X.select_dtypes(exclude="object").columns.tolist()

# 4. Convert text categories into numeric values
preprocessor = ColumnTransformer([
    ("categories", OneHotEncoder(handle_unknown="ignore"),
     categorical_cols),
    ("numbers", "passthrough", numeric_cols)
])

# 5. Split data into training and testing sets
X_train, X_test, y_train, y_test = train_test_split(
    X, y,
    test_size=0.2,
    random_state=42,
    stratify=y
)

# 6. Create the model
model = Pipeline([
    ("preprocessing", preprocessor),
    ("classifier", RandomForestClassifier(
        n_estimators=100,
        class_weight="balanced",
        random_state=42,
        n_jobs=-1
    ))
])

# 7. Train the model
model.fit(X_train, y_train)

# 8. Evaluate the model
predictions = model.predict(X_test)
probabilities = model.predict_proba(X_test)[:, 1]

print("Classification Report:")
print(classification_report(
    y_test, predictions,
    target_names=["No", "Yes"],
    zero_division=0
))

print("ROC-AUC:", round(
    roc_auc_score(y_test, probabilities), 4
))

# 9. Save the trained model
joblib.dump(model, "leadpulse_model.joblib")
print("Model saved successfully!")
